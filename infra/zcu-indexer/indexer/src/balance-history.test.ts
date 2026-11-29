import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type pg from "pg";
import { BALANCE_HISTORY_SCHEMA } from "./balance-history-schema";
import {
  genesisAlloc,
  touchedAccounts,
  assertExtension,
  wei,
  GENESIS_HASH,
  type ReplayBlock,
} from "./balance-history-core";
import { saveHistoryBlock } from "./balance-history-store";
import { readBalanceHistory } from "../../api/src/balance-history";

const a = `0x${"1".repeat(40)}`;
const b = `0x${"2".repeat(40)}`;
const c = `0x${"3".repeat(40)}`;
const d = `0x${"4".repeat(40)}`;
const hash1 = `0x${"1".repeat(64)}`;
const block = (height: number): ReplayBlock => ({
  number: `0x${height.toString(16)}`,
  hash: height ? hash1 : GENESIS_HASH,
  parentHash: height ? GENESIS_HASH : `0x${"0".repeat(64)}`,
  timestamp: `0x${(height * 86400).toString(16)}`,
  miner: a,
  uncles: [],
  transactions: [],
});

test("genesis starts from exact allocations and rejects the wrong network or unsupported mutations", () => {
  expect(
    genesisAlloc({
      config: { chainId: 90031273 },
      alloc: { [a]: { balance: "1000000000000000000001" } },
    }).get(a),
  ).toBe("1000000000000000000001");
  expect(() => genesisAlloc({ config: { chainId: 1 }, alloc: {} })).toThrow("Wrong genesis");
  expect(() =>
    genesisAlloc({ config: { chainId: 90031273, daoForkSupport: true }, alloc: {} }),
  ).toThrow("DAO");
});

test("mining reward account is captured even in empty blocks, without hardcoded reward amounts", () => {
  expect(touchedAccounts(block(1), [])).toEqual([a]);
});

test("internal creation, selfdestruct recipients, and reverted scopes are all checked against final state", () => {
  const blk = block(1);
  blk.transactions = [{ hash: hash1, from: b, to: c }];
  const traces = [
    {
      result: {
        type: "CALL",
        from: b,
        to: c,
        calls: [
          { type: "CREATE2", from: c, to: d },
          { type: "SELFDESTRUCT", from: d, to: a },
          { type: "CALL", from: c, to: b, error: "execution reverted" },
        ],
      },
    },
  ];
  expect(touchedAccounts(blk, traces)).toEqual([a, b, c, d]);
});

test("missing traces, trace failures and transaction mismatch cannot authorize progress", () => {
  const blk = block(1);
  blk.transactions = [{ hash: hash1, from: b, to: c }];
  expect(() => touchedAccounts(blk, [])).toThrow("Missing transaction traces");
  expect(() => touchedAccounts(blk, [{ error: "timeout" }])).toThrow("Trace failed");
  expect(() => touchedAccounts(blk, [{ result: { type: "CALL", from: c, to: b } }])).toThrow(
    "order mismatch",
  );
});

test("top-level created accounts and failed creations are compatible with native callTracer", () => {
  const blk = block(1);
  blk.transactions = [{ hash: hash1, from: b, to: null }];
  expect(
    touchedAccounts(blk, [
      {
        result: {
          type: "CREATE",
          from: b,
          to: c,
          calls: [{ type: "CREATE2", from: c, error: "out of gas" }],
        },
      },
    ]),
  ).toEqual([a, b, c]);
  expect(
    touchedAccounts(blk, [{ result: { type: "CREATE", from: b, error: "execution reverted" } }]),
  ).toEqual([a, b]);
});

test("no hole, changed parent, wrong genesis or uncle-rule mismatch can advance history", () => {
  expect(() => assertExtension(block(1), 2, GENESIS_HASH)).toThrow("non-contiguous");
  expect(() => assertExtension(block(1), 1, hash1)).toThrow("canonical checkpoint");
  expect(() => assertExtension({ ...block(0), hash: hash1 }, 0, null)).toThrow(
    "canonical checkpoint",
  );
  expect(() => assertExtension({ ...block(1), uncles: [hash1] }, 1, GENESIS_HASH)).toThrow("uncle");
  expect(() => wei(undefined)).toThrow("Missing");
  expect(wei("0x0")).toBe("0");
});

test("atomic history saves, carry-forward buckets, zero accounts and canonical rollback", async () => {
  const db = new PGlite();
  const client = {
    query: (sql: string, params?: unknown[]) => db.query(sql, params),
  } as unknown as pg.PoolClient;
  const pool = {
    connect: async () => ({ query: client.query, release: () => {} }),
  } as unknown as pg.Pool;
  try {
    await db.exec(
      await readFile(new URL("../../postgres/init/001-schema.sql", import.meta.url), "utf8"),
    );
    await db.exec(BALANCE_HISTORY_SCHEMA);
    await db.exec(BALANCE_HISTORY_SCHEMA); // Index/schema creation remains idempotent.
    const rollbackIndex = await db.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE tablename='balance_history_values' AND indexname='balance_history_values_block_idx'",
    );
    expect(rollbackIndex.rows[0]?.indexdef).toContain("(block_number)");
    await db.query(
      `INSERT INTO blocks(number,hash,parent_hash,timestamp,miner,difficulty,gas_used,gas_limit,size) VALUES (0,$1,$2,0,$3,1,0,1,1),(1,$2,$1,86400,$3,1,0,1,1)`,
      [GENESIS_HASH, hash1, a],
    );
    await db.exec("UPDATE index_state SET last_indexed_block=1");
    await saveHistoryBlock(client, block(0), "digest", new Map([[b, "1000000000000000000001"]]));
    // A missing canonical row rolls the entire attempted checkpoint back.
    await expect(saveHistoryBlock(client, block(2), "digest", new Map([[b, "0"]]))).rejects.toThrow(
      "Canonical block changed",
    );
    expect((await db.query("SELECT number FROM balance_history_blocks")).rows).toHaveLength(1);
    // Real state includes rewards/internal changes; no transaction-delta reconstruction.
    await saveHistoryBlock(
      client,
      block(1),
      "digest",
      new Map([
        [a, "212000000000000000000"],
        [b, "999"],
      ]),
    );
    const history = await readBalanceHistory(pool, b, "all", 8);
    expect(history?.history.map((p) => p.balance)).toEqual(["1000000000000000000001", "999"]);
    expect(history?.coverage.caughtUpToIndexer).toBe(true);
    const unknown = await readBalanceHistory(pool, d, "7d", 8);
    expect(unknown?.history.map((p) => p.balance)).toEqual(["0", "0"]);
    await db.exec("DELETE FROM blocks WHERE number=1; UPDATE index_state SET last_indexed_block=0");
    expect((await db.query("SELECT number FROM balance_history_blocks")).rows).toEqual([
      { number: 0 },
    ]);
    expect(
      (
        await db.query(
          "SELECT balance_wei::text AS balance FROM balance_history_values WHERE address=$1 ORDER BY block_number",
          [b],
        )
      ).rows,
    ).toEqual([{ balance: "1000000000000000000001" }]);
    await expect(
      saveHistoryBlock(client, block(1), "digest", new Map([[b, "42"]])),
    ).rejects.toThrow();
    const replacement = `0x${"a".repeat(64)}`;
    await db.query(
      `INSERT INTO blocks(number,hash,parent_hash,timestamp,miner,difficulty,gas_used,gas_limit,size) VALUES (1,$1,$2,86400,$3,1,0,1,1)`,
      [replacement, GENESIS_HASH, a],
    );
    await saveHistoryBlock(
      client,
      { ...block(1), hash: replacement },
      "digest",
      new Map([[b, "0"]]),
    );
    expect((await readBalanceHistory(pool, b, "all", 8))?.history.map((p) => p.balance)).toEqual([
      "1000000000000000000001",
      "0",
    ]);
    const hash2 = `0x${"b".repeat(64)}`;
    await db.query(
      `INSERT INTO blocks(number,hash,parent_hash,timestamp,miner,difficulty,gas_used,gas_limit,size) VALUES (2,$1,$2,172800,$3,1,0,1,1)`,
      [hash2, replacement, a],
    );
    await saveHistoryBlock(
      client,
      { ...block(2), hash: hash2, parentHash: replacement },
      "digest",
      new Map([[b, "0"]]),
    );
    expect(
      (await db.query("SELECT block_number FROM balance_history_values WHERE address=$1", [b]))
        .rows,
    ).toHaveLength(2);
    expect((await readBalanceHistory(pool, b, "30d", 8))?.history.at(-1)?.balance).toBe("0");
    expect((await readBalanceHistory(pool, b, "30d", 8))?.history.at(-1)?.blockHash).toBe(hash2);
  } finally {
    await db.close();
  }
});

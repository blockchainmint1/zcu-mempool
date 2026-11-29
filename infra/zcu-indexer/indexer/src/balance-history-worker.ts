// Opt-in Node worker: a separate archive node executes the chain; this worker records exact closing balances.
import { readGenesisFile } from "./balance-genesis-file.js";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { pool, waitForDb } from "./db.js";
import { BALANCE_HISTORY_SCHEMA } from "./balance-history-schema.js";
import { archiveClient } from "./balance-history-rpc.js";
import {
  assertExtension,
  genesisAlloc,
  touchedAccounts,
  wei,
  CHAIN_ID,
  GENESIS_HASH,
  type ReplayBlock,
} from "./balance-history-core.js";
import { saveHistoryBlock } from "./balance-history-store.js";

const shutdown = new AbortController();
for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => shutdown.abort());

async function main(): Promise<void> {
  const url = process.env["BALANCE_ARCHIVE_RPC_URL"];
  const filename = process.env["BALANCE_GENESIS_FILE"];
  const expected = process.env["BALANCE_GENESIS_SHA256"];
  if (!url || !filename || !expected || !/^[0-9a-f]{64}$/.test(expected))
    throw new Error("Archive endpoint and independently verified genesis file/digest are required");
  const file = await readGenesisFile(filename);
  if (
    file.byteLength > 16 * 1024 * 1024 ||
    createHash("sha256").update(file).digest("hex") !== expected
  )
    throw new Error("Genesis export digest mismatch or size limit");
  const alloc = genesisAlloc(JSON.parse(file.toString("utf8")));
  const archive = archiveClient(url);
  const signal = () => AbortSignal.any([shutdown.signal, AbortSignal.timeout(30_000)]);
  if (Number(BigInt(await archive.call<string>("eth_chainId", [], signal()))) !== CHAIN_ID)
    throw new Error("Archive node is on the wrong chain");
  const genesis = await archive.call<ReplayBlock>("eth_getBlockByNumber", ["0x0", true], signal());
  if (genesis.hash !== GENESIS_HASH) throw new Error("Archive genesis hash mismatch");
  const genesisBalances = await archive.balances([...alloc.keys()], genesis.hash, signal());
  [...alloc.entries()].forEach(([address, balance], i) => {
    if (wei(genesisBalances[i]) !== balance)
      throw new Error(`Genesis allocation mismatch for ${address}`);
  });
  await waitForDb();
  const client = await pool.connect();
  try {
    // Session lock: only one replay worker can run, including across containers.
    const lock = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_lock(90031274) AS acquired",
    );
    if (!lock.rows[0]?.acquired) throw new Error("Another balance replay worker is active");
    await client.query(BALANCE_HISTORY_SCHEMA);
    console.log("[balance-history] verified archive/genesis; sequential replay enabled");
    while (!shutdown.signal.aborted) {
      let replayHeight = -1;
      try {
        const state = await client.query<{ number: number; hash: string; genesis_digest: string }>(
          "SELECT number,hash,genesis_digest FROM balance_history_blocks ORDER BY number DESC LIMIT 1",
        );
        const tip = state.rows[0];
        if (tip && tip.genesis_digest !== expected)
          throw new Error("Stored history uses a different genesis export");
        const next = tip ? Number(tip.number) + 1 : 0;
        replayHeight = next;
        const canonical = await client.query<{ hash: string }>(
          "SELECT hash FROM blocks WHERE number=$1",
          [next],
        );
        const hash = canonical.rows[0]?.hash;
        if (!hash) {
          await delay(5000, undefined, { signal: shutdown.signal });
          continue;
        }
        const deadline = signal();
        const block = await archive.call<ReplayBlock>("eth_getBlockByHash", [hash, true], deadline);
        assertExtension(block, next, tip?.hash ?? null);
        let addresses: string[];
        if (next === 0) addresses = [...alloc.keys()];
        else {
          const traces = block.transactions.length
            ? await archive.call<unknown>(
                "debug_traceBlockByHash",
                [
                  hash,
                  {
                    tracer: "callTracer",
                    timeout: "15s",
                    reexec: 0,
                    tracerConfig: { onlyTopCall: false },
                  },
                ],
                deadline,
              )
            : [];
          addresses = touchedAccounts(block, traces);
        }
        const values = await archive.balances(addresses, hash, deadline);
        const closing = new Map(addresses.map((address, i) => [address, wei(values[i])]));
        // A hash-pinned balance is canonical at read time. Recheck the block before commit;
        // the indexer's composite FK remains the authority during DB changes.
        const check = await archive.call<ReplayBlock>(
          "eth_getBlockByNumber",
          [block.number, false],
          deadline,
        );
        if (check.hash !== hash) throw new Error("Archive fork changed; replay paused");
        await saveHistoryBlock(client, block, expected, closing);
        if (next % 100 === 0)
          console.log(`[balance-history] checkpoint ${next}; ${addresses.length} touched accounts`);
        await delay(250, undefined, { signal: shutdown.signal });
      } catch (error) {
        if (shutdown.signal.aborted) break;
        // No remote URLs, credentials, payloads or host details in logs.
        const message = error instanceof Error ? error.message : "";
        const reason = /limit|oversized|outside uint256/.test(message)
          ? "CAPACITY_LIMIT_REQUIRES_REVIEW"
          : /genesis export|genesis|DAO|uncle/.test(message)
            ? "CONFIGURATION_REQUIRES_REVIEW"
            : /checkpoint|Canonical|fork|canonical/.test(message)
              ? "CANONICAL_RETRY"
              : /Trace|trace/.test(message)
                ? "TRACE_UNAVAILABLE"
                : "STATE_OR_DATABASE_UNAVAILABLE";
        console.warn(
          `[balance-history] paused at block ${replayHeight}; reason=${reason}; no progress committed`,
        );
        await delay(5000, undefined, { signal: shutdown.signal });
      }
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock(90031274)").catch(() => {});
    client.release();
    await pool.end();
  }
}
main().catch(() => {
  console.error(
    "[balance-history] startup failed; verify private archive and genesis prerequisites",
  );
  process.exitCode = 1;
  void pool.end();
});

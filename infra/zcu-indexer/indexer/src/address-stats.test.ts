import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import {
  REBUILD_ADDRESS_STATS,
  DELETE_ORPHAN_ADDRESSES,
  AFFECTED_ADDRESSES,
  UPSERT_ADDRESS,
} from "./address-stats";

test("rollback and re-index restore canonical counts and address dates", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      await readFile(new URL("../../postgres/init/001-schema.sql", import.meta.url), "utf8"),
    );
    await db.exec(`INSERT INTO blocks (number,hash,parent_hash,timestamp,miner,difficulty,gas_used,gas_limit,size)
      VALUES (0,'h0','p',0,'miner',1,0,1,1),(1,'h1','h0',1,'miner',1,0,1,1);
      INSERT INTO transactions (hash,block_number,block_hash,tx_index,from_addr,to_addr,value,gas,gas_price,nonce,timestamp)
      VALUES ('t0',0,'h0',0,'alice','alice',0,1,1,0,0), ('t1',1,'h1',0,'alice','bob',0,1,1,1,1);
      INSERT INTO addresses (address,first_seen_block,last_seen_block,tx_count) VALUES ('alice',0,1,99);`);
    await db.query(REBUILD_ADDRESS_STATS, [null]);
    expect(
      (
        await db.query<{ tx_count: number }>(
          "SELECT tx_count::int FROM addresses WHERE address='alice'",
        )
      ).rows[0]?.tx_count,
    ).toBe(2);
    const affected = (await db.query<{ address: string }>(AFFECTED_ADDRESSES, [0])).rows.map(
      (r) => r.address,
    );
    await db.exec("DELETE FROM blocks WHERE number > 0");
    await db.query(REBUILD_ADDRESS_STATS, [affected]);
    await db.query(DELETE_ORPHAN_ADDRESSES, [affected]);
    expect(
      (
        await db.query(
          "SELECT tx_count::int, first_seen_block::int, last_seen_block::int FROM addresses WHERE address='alice'",
        )
      ).rows,
    ).toEqual([{ tx_count: 1, first_seen_block: 0, last_seen_block: 0 }]);
    expect((await db.query("SELECT address FROM addresses WHERE address='bob'")).rows).toEqual([]);
    // A second rebuild is idempotent, not another increment.
    await db.query(REBUILD_ADDRESS_STATS, [null]);
    expect(
      (
        await db.query<{ tx_count: number }>(
          "SELECT tx_count::int FROM addresses WHERE address='alice'",
        )
      ).rows[0]?.tx_count,
    ).toBe(1);
    await db.exec("UPDATE addresses SET balance_updated_at = now() WHERE address='alice'");
    await db.query(UPSERT_ADDRESS, ["alice", 1, 1, 1, false]);
    expect(
      (await db.query("SELECT balance_updated_at FROM addresses WHERE address='alice'")).rows,
    ).toEqual([{ balance_updated_at: null }]);
  } finally {
    await db.close();
  }
});

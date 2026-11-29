import type pg from "pg";
import type { ReplayBlock } from "./balance-history-core.js";

/** Network reads MUST finish before this transaction. A canonical rollback cascades all history.
 * FK and row locks prevent canonical block replacement while saving its closing balances.
 */
export async function saveHistoryBlock(
  client: pg.PoolClient,
  block: ReplayBlock,
  digest: string,
  balances: Map<string, string>,
): Promise<void> {
  const height = Number(BigInt(block.number));
  await client.query("BEGIN");
  try {
    // Fixed query count + bulk insert: at most four data statements (2s each),
    // no per-account network/query loop holding canonical locks. Idle sessions self-terminate.
    await client.query("SET LOCAL statement_timeout = '2s'");
    await client.query("SET LOCAL lock_timeout = '500ms'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '10s'");
    const canonical = await client.query<{ hash: string }>(
      "SELECT hash FROM blocks WHERE number=$1 FOR KEY SHARE",
      [height],
    );
    if (canonical.rows[0]?.hash !== block.hash)
      throw new Error("Canonical block changed; retry replay");
    const previous = await client.query<{ number: number; hash: string; genesis_digest: string }>(
      "SELECT number, hash, genesis_digest FROM balance_history_blocks ORDER BY number DESC LIMIT 1",
    );
    const tip = previous.rows[0];
    if (
      height === 0
        ? !!tip
        : Number(tip?.number) !== height - 1 ||
          tip?.hash !== block.parentHash ||
          tip?.genesis_digest !== digest
    )
      throw new Error("History checkpoint changed; retry replay");
    await client.query(
      "INSERT INTO balance_history_blocks(number,hash,parent_hash,timestamp,genesis_digest) VALUES($1,$2,$3,$4,$5)",
      [height, block.hash, block.parentHash, Number(BigInt(block.timestamp)), digest],
    );
    await client.query(
      `INSERT INTO balance_history_values(address,block_number,block_hash,balance_wei)
       SELECT incoming.address,$2,$3,incoming.balance::numeric
       FROM unnest($1::text[],$4::text[]) AS incoming(address,balance)
       LEFT JOIN LATERAL (
         SELECT balance_wei FROM balance_history_values WHERE address=incoming.address ORDER BY block_number DESC LIMIT 1
       ) previous ON true
       WHERE previous.balance_wei IS DISTINCT FROM incoming.balance::numeric`,
      [[...balances.keys()], height, block.hash, [...balances.values()]],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  }
}

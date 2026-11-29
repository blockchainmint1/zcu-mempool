import type pg from "pg";

export type HistoryWindow = "7d" | "30d" | "all";
const SECONDS: Record<HistoryWindow, number | null> = {
  "7d": 7 * 86400,
  "30d": 30 * 86400,
  all: null,
};

/** Timestamp buckets carry forward the last EXACT closing balance; they are not averages.
 * Bounded indexed lookups, not a table-wide balance scan. Repeatable read prevents mixed forks.
 */
export async function readBalanceHistory(
  pool: pg.Pool,
  address: string,
  window: HistoryWindow,
  limit: number,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '5s'");
    const metadata = await client.query<{
      number: number;
      hash: string;
      timestamp: number;
      genesis_timestamp: number;
      indexed_tip: number;
    }>(`SELECT h.number,h.hash,h.timestamp,g.timestamp AS genesis_timestamp,s.last_indexed_block AS indexed_tip
      FROM balance_history_blocks h
      JOIN blocks b ON b.number=h.number AND b.hash=h.hash
      JOIN balance_history_blocks g ON g.number=0
      CROSS JOIN index_state s WHERE s.id=1 ORDER BY h.number DESC LIMIT 1`);
    const tip = metadata.rows[0];
    if (!tip) {
      await client.query("COMMIT");
      return null;
    }
    const seconds = SECONDS[window];
    const start =
      seconds == null
        ? Number(tip.genesis_timestamp)
        : Math.max(Number(tip.genesis_timestamp), Number(tip.timestamp) - seconds);
    const rows = await client.query<{
      block_number: number;
      block_hash: string;
      timestamp: number;
      balance: string;
    }>(
      `
      WITH times AS (
        SELECT $2::bigint + floor(($3::bigint-$2::bigint)*i::numeric/($4::int-1))::bigint AS t
        FROM generate_series(0,$4::int-1) i
      )
      SELECT DISTINCT ON (h.number) h.number AS block_number,h.hash AS block_hash,h.timestamp,
        COALESCE(v.balance_wei,0)::text AS balance
      FROM times
      CROSS JOIN LATERAL (SELECT number,hash,timestamp FROM balance_history_blocks WHERE timestamp<=times.t ORDER BY timestamp DESC LIMIT 1) h
      LEFT JOIN LATERAL (SELECT balance_wei FROM balance_history_values WHERE address=$1 AND block_number<=h.number ORDER BY block_number DESC LIMIT 1) v ON true
      ORDER BY h.number`,
      [address, start, Number(tip.timestamp), limit],
    );
    await client.query("COMMIT");
    return {
      address,
      source: "indexer" as const,
      window,
      requestedWindow: window,
      sampledBlocks: rows.rows.length,
      missingSamples: 0,
      coverage: {
        fromBlock: 0,
        throughBlock: Number(tip.number),
        throughHash: tip.hash,
        indexedTip: Number(tip.indexed_tip),
        lagBlocks: Math.max(0, Number(tip.indexed_tip) - Number(tip.number)),
        caughtUpToIndexer: Number(tip.number) === Number(tip.indexed_tip),
      },
      history: rows.rows.map((r) => ({
        blockNumber: Number(r.block_number),
        blockHash: r.block_hash,
        timestamp: Number(r.timestamp),
        balance: r.balance,
      })),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

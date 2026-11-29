// Idempotent schema migrations.
//
// postgres/init/*.sql only runs on a *fresh* data directory, so an existing
// deployment would never see new tables. The indexer therefore applies the
// same statements itself on every boot; all of them are CREATE ... IF NOT
// EXISTS, so running them repeatedly is a no-op.

import { pool, withTransaction } from "./db.js";
import { REBUILD_ADDRESS_STATS, DELETE_ORPHAN_ADDRESSES } from "./address-stats.js";
import { REPAIR_IMPACT_SQL } from "./repair-impact.js";

const STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS token_meta (
     address          TEXT PRIMARY KEY,
     type             TEXT NOT NULL DEFAULT 'unknown',
     name             TEXT,
     symbol           TEXT,
     decimals         INT,
     total_supply     NUMERIC(78,0),
     first_seen_block BIGINT,
     checked_at       TIMESTAMPTZ,
     attempts         INT NOT NULL DEFAULT 0
   )`,
  `CREATE INDEX IF NOT EXISTS token_meta_checked_idx ON token_meta (checked_at NULLS FIRST)`,
  `CREATE TABLE IF NOT EXISTS contracts (
     address               TEXT PRIMARY KEY,
     name                  TEXT NOT NULL,
     compiler_version      TEXT NOT NULL,
     evm_version           TEXT,
     optimization          BOOLEAN NOT NULL DEFAULT FALSE,
     optimization_runs     INT,
     license               TEXT,
     source_code           TEXT NOT NULL,
     abi                   JSONB NOT NULL,
     constructor_arguments TEXT,
     compiler_settings     JSONB,
     verified_at           TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS contracts_verified_idx ON contracts (verified_at DESC)`,
];

export async function migrate(): Promise<void> {
  for (const sql of STATEMENTS) {
    await pool.query(sql);
  }
  await withTransaction(async (c) => {
    await c.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    );
    await c.query("SELECT pg_advisory_xact_lock(90031273)");
    const applied = await c.query("SELECT 1 FROM schema_migrations WHERE name = $1", [
      "canonical-integrity-v1",
    ]);
    if (applied.rows.length) return;
    // Repair existing holes and incomplete receipts by rewinding only the
    // damaged tail. Sources in contracts/token_meta are deliberately retained.
    const { rows } = await c.query<{ bad_height: number | null }>(`
      WITH ordered AS (SELECT number, lag(number, 1, -1::bigint) OVER (ORDER BY number) AS previous FROM blocks),
      bad AS (
        SELECT previous + 1 AS height FROM ordered WHERE number <> previous + 1
        UNION SELECT b.number FROM blocks b WHERE b.tx_count <> (SELECT count(*) FROM transactions t WHERE t.block_number = b.number)
        UNION SELECT block_number FROM transactions WHERE gas_used IS NULL OR fee_wei IS NULL OR status IS NULL
      ) SELECT min(height) AS bad_height FROM bad`);
    const bad = rows[0]?.bad_height;
    if (bad != null) {
      const impact = await c.query(REPAIR_IMPACT_SQL, [bad]);
      const counts = impact.rows[0];
      console.warn(
        `Repairing incomplete history: rewinding to ${Number(bad) - 1}; ${counts?.affected_blocks ?? "unknown"} blocks and ${counts?.affected_transactions ?? "unknown"} transactions will be re-indexed. Historical pages remain incomplete until backfill catches up.`,
      );
      await c.query("DELETE FROM blocks WHERE number >= $1", [bad]);
    }
    await c.query(REBUILD_ADDRESS_STATS, [null]);
    await c.query(DELETE_ORPHAN_ADDRESSES, [null]);
    await c.query(`UPDATE index_state SET last_indexed_block = COALESCE((SELECT max(number) FROM blocks), -1),
      last_indexed_hash = (SELECT hash FROM blocks ORDER BY number DESC LIMIT 1), updated_at = now() WHERE id = 1`);
    await c.query("INSERT INTO schema_migrations (name) VALUES ($1)", ["canonical-integrity-v1"]);
  });
}

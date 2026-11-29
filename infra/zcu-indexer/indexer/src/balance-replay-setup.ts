import type pg from "pg";
import { BALANCE_HISTORY_SCHEMA } from "./balance-history-schema.js";

// pg supports this per-query option at runtime; pinned @types/pg omits it.
interface TimedQuery extends pg.QueryConfig {
  query_timeout: number;
}

export const REPLAY_SETUP_LIMITS = {
  statementMs: 60_000,
  lockMs: 5_000,
  clientMs: 65_000,
} as const;

/** Fatal setup failures are never interpreted as ordinary replay reconnections. */
export class ReplaySetupError extends Error {
  readonly reason: "SCHEMA_SETUP_TIMEOUT" | "SCHEMA_SETUP_FAILED";

  constructor(cause: unknown) {
    super("Balance history schema setup requires operator review", { cause });
    const code = cause instanceof Error && "code" in cause ? String(cause.code) : "";
    this.reason =
      ["57014", "55P03"].includes(code) ||
      (cause instanceof Error && /query read timeout/i.test(cause.message))
        ? "SCHEMA_SETUP_TIMEOUT"
        : "SCHEMA_SETUP_FAILED";
  }
}

/** Caller already owns the singleton lock. Override only setup queries' client timeouts.
 * One atomic transaction prevents partial setup; destroying a failed session rolls it back.
 * Statement and lock limits are transaction-local and cannot leak into ordinary replay.
 */
export async function initializeReplaySchema(
  client: pg.PoolClient,
  schema = BALANCE_HISTORY_SCHEMA,
  limits: { statementMs: number; lockMs: number; clientMs: number } = REPLAY_SETUP_LIMITS,
): Promise<void> {
  if (
    !Number.isInteger(limits.statementMs) ||
    limits.statementMs < 1 ||
    limits.statementMs > REPLAY_SETUP_LIMITS.statementMs ||
    !Number.isInteger(limits.lockMs) ||
    limits.lockMs < 1 ||
    limits.lockMs > REPLAY_SETUP_LIMITS.lockMs ||
    !Number.isInteger(limits.clientMs) ||
    limits.clientMs <= limits.statementMs ||
    limits.clientMs > REPLAY_SETUP_LIMITS.clientMs
  )
    throw new ReplaySetupError(new Error("Invalid setup bounds"));
  const expires = performance.now() + limits.clientMs;
  const query = async (text: string) => {
    const remaining = Math.floor(expires - performance.now());
    if (remaining <= 0) throw new Error("Query read timeout");
    const config: TimedQuery = { text, query_timeout: remaining };
    await client.query(config);
  };
  try {
    await query(`BEGIN;
        SET LOCAL statement_timeout = '${limits.statementMs}ms';
        SET LOCAL lock_timeout = '${limits.lockMs}ms';`);
    await query(schema);
    // Never send COMMIT alongside DDL: pg's client timeout does not cancel queued server SQL.
    // A failed/timed-out schema query must leave an uncommitted transaction for destruction.
    await query("COMMIT");
  } catch (error) {
    throw new ReplaySetupError(error);
  }
}

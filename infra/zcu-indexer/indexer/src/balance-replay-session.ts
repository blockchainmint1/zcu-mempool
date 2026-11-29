import type pg from "pg";
import { setTimeout as delay } from "node:timers/promises";
import { ReplaySetupError } from "./balance-replay-setup.js";

export const REPLAY_LOCK = 90031274;

export function isConnectionFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = "code" in error ? String(error.code) : "";
  return (
    /^08/.test(code) ||
    ["57P01", "57P02", "57P03", "ECONNRESET", "ECONNREFUSED", "EPIPE", "ETIMEDOUT"].includes(
      code,
    ) ||
    /connection (?:terminated|closed)|not queryable|query read timeout/i.test(error.message)
  );
}

/** Never reuse a failed session or run replay before acquiring its own singleton lock. */
export async function withReplaySessions(
  pool: Pick<pg.Pool, "connect">,
  shutdown: AbortSignal,
  run: (client: pg.PoolClient, signal: AbortSignal) => Promise<void>,
  report: (reason: "DATABASE_SESSION_LOST" | "DATABASE_RECONNECT" | "REPLAY_LOCK_BUSY") => void,
  retryMs = 5000,
): Promise<void> {
  while (!shutdown.aborted) {
    let client: pg.PoolClient | undefined;
    let broken = false;
    let locked = false;
    const lost = new AbortController();
    const onError = () => {
      broken = true;
      lost.abort(); // Cancels archive reads before the session can be replaced.
    };
    try {
      client = await pool.connect();
      client.on("error", onError);
      if (shutdown.aborted) return;
      const lock = await client.query<{ acquired: boolean }>(
        `SELECT pg_try_advisory_lock(${REPLAY_LOCK}) AS acquired`,
      );
      locked = lock.rows[0]?.acquired === true;
      if (locked && !lost.signal.aborted)
        await run(client, AbortSignal.any([shutdown, lost.signal]));
      else if (!locked) report("REPLAY_LOCK_BUSY");
      if (broken && !shutdown.aborted) report("DATABASE_SESSION_LOST");
    } catch (error) {
      if (shutdown.aborted) return;
      if (error instanceof ReplaySetupError) {
        broken = true; // Destroy even a healthy socket: setup may have an aborted transaction.
        throw error; // Bounded setup failure is fatal, even if the socket also emitted an error.
      }
      if (!client || broken || isConnectionFailure(error)) {
        broken = true;
        lost.abort();
        report(client ? "DATABASE_SESSION_LOST" : "DATABASE_RECONNECT");
      } else throw error; // Configuration/schema errors must not be hidden by reconnects.
    } finally {
      if (client) {
        if (locked && !broken) {
          try {
            await client.query(`SELECT pg_advisory_unlock(${REPLAY_LOCK})`);
          } catch {
            broken = true;
          }
        }
        client.release(broken);
        client.removeListener("error", onError);
      }
    }
    if (!shutdown.aborted) {
      try {
        await delay(retryMs, undefined, { signal: shutdown });
      } catch {
        if (!shutdown.aborted) throw new Error("Replay retry interrupted");
      }
    }
  }
}

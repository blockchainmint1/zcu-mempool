import { expect, test } from "bun:test";
import pg from "pg";
import { initializeReplaySchema, ReplaySetupError } from "./balance-replay-setup";
import { REPLAY_LOCK, withReplaySessions } from "./balance-replay-session";

const url = process.env["ZCU_REPLAY_TEST_DATABASE_URL"];

// Delays, lock contention and forced client destruction are strictly local/disposable.
test.skipIf(!url)(
  "real schema setup survives slow initialization and stops atomically on bounded failures",
  async () => {
    if (!url) throw new Error("Disposable test database URL required");
    const parsed = new URL(url);
    if (
      !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      parsed.pathname !== "/zcu_replay_test"
    )
      throw new Error("Setup fault tests require a disposable localhost zcu_replay_test database");
    const admin = new pg.Pool({ connectionString: url, max: 2 });
    const schema = "replay_setup_test";
    await admin.query(`CREATE SCHEMA ${schema}`);
    const pool = new pg.Pool({
      connectionString: url,
      max: 2,
      query_timeout: 5000,
      options: `-c search_path=${schema}`,
    });
    pool.on("error", () => {});
    try {
      await pool.query(
        "CREATE TABLE blocks (number bigint PRIMARY KEY, hash text UNIQUE NOT NULL)",
      );
      const stop = new AbortController();
      await withReplaySessions(
        pool,
        stop.signal,
        async (client) => {
          // This intentionally exceeds the unchanged ordinary five-second client bound.
          await initializeReplaySchema(
            client,
            "SELECT pg_sleep(5.2);" + "CREATE TABLE setup_completed (id int);",
          );
          expect(
            (await client.query("SELECT to_regclass('setup_completed') AS name")).rows[0]?.name,
          ).toBe("setup_completed");
          expect((await client.query("SHOW statement_timeout")).rows[0]?.statement_timeout).toBe(
            "0",
          );
          expect((await client.query("SHOW lock_timeout")).rows[0]?.lock_timeout).toBe("0");
          await initializeReplaySchema(client); // Real production schema, twice for idempotency.
          await initializeReplaySchema(client);
          await expect(client.query("SELECT pg_sleep(5.2)")).rejects.toThrow("Query read timeout");
          stop.abort();
        },
        () => {},
        5,
      );

      const blocker = await admin.connect();
      await blocker.query(`BEGIN; LOCK TABLE ${schema}.blocks IN ACCESS EXCLUSIVE MODE`);
      try {
        for (const phase of ["statement", "client", "lock", "invalid", "socket"] as const) {
          let runs = 0;
          let reports = 0;
          const began = performance.now();
          let caught: unknown;
          try {
            await withReplaySessions(
              pool,
              new AbortController().signal,
              async (client) => {
                runs++;
                if (phase === "socket") {
                  const pid = (
                    await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")
                  ).rows[0]?.pid;
                  if (!pid) throw new Error("Disposable setup backend PID missing");
                  const pending = initializeReplaySchema(
                    client,
                    "CREATE TABLE failed_socket (id int); SELECT pg_sleep(5);",
                  );
                  // Observe the actual pending setup SQL from a separate database session.
                  const observed = pending.then(
                    () => null,
                    (error) => error,
                  );
                  for (let i = 0; i < 50; i++) {
                    const row = (
                      await admin.query<{ state: string; query: string }>(
                        "SELECT state,query FROM pg_stat_activity WHERE pid=$1",
                        [pid],
                      )
                    ).rows[0];
                    if (row?.state === "active" && row.query.includes("failed_socket")) break;
                    if (i === 49) throw new Error("Setup query was not observed pending");
                    await Bun.sleep(10);
                  }
                  await admin.query("SELECT pg_terminate_backend($1)", [pid]);
                  throw await observed;
                }
                const sql =
                  `CREATE TABLE failed_${phase} (id int);` +
                  (phase === "statement"
                    ? "SELECT pg_sleep(0.2);"
                    : phase === "client"
                      ? "SELECT pg_sleep(0.04);".repeat(8)
                      : phase === "lock"
                        ? "SELECT * FROM blocks;"
                        : "SELECT missing_setup_column;");
                await initializeReplaySchema(client, sql, {
                  statementMs: 100,
                  lockMs: 50,
                  clientMs: 150,
                });
              },
              () => {
                reports++;
              },
              5,
            );
          } catch (error) {
            caught = error;
          }
          expect(caught).toBeInstanceOf(ReplaySetupError);
          if (!(caught instanceof ReplaySetupError)) throw new Error("Setup did not stop");
          expect(caught.reason).toBe(
            phase === "invalid" || phase === "socket"
              ? "SCHEMA_SETUP_FAILED"
              : "SCHEMA_SETUP_TIMEOUT",
          );
          expect(runs).toBe(1);
          expect(reports).toBe(0);
          expect(performance.now() - began).toBeLessThan(2000);
          // Independent connection: failed setup leaves neither committed DDL nor a singleton owner.
          const inspector = await admin.connect();
          try {
            for (let i = 0; i < 50; i++) {
              const acquired = (
                await inspector.query<{ acquired: boolean }>(
                  `SELECT pg_try_advisory_lock(${REPLAY_LOCK}) AS acquired`,
                )
              ).rows[0]?.acquired;
              if (acquired) break;
              if (i === 49) throw new Error("Failed setup retained singleton lock");
              await Bun.sleep(10);
            }
            expect(
              (
                await inspector.query("SELECT to_regclass($1) AS name", [
                  `${schema}.failed_${phase}`,
                ])
              ).rows[0]?.name,
            ).toBeNull();
          } finally {
            inspector.release(true);
          }
        }
      } finally {
        await blocker.query("ROLLBACK");
        blocker.release();
      }
    } finally {
      await pool.end();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    }
  },
  30_000,
);

import { expect, test } from "bun:test";
import pg from "pg";
import { withReplaySessions, REPLAY_LOCK } from "./balance-replay-session";
import { BALANCE_HISTORY_SCHEMA } from "./balance-history-schema";
import { saveHistoryBlock } from "./balance-history-store";
import { GENESIS_HASH, type ReplayBlock } from "./balance-history-core";

// Opt-in integration tests only against a disposable localhost database with an explicit name.
// Never use DATABASE_URL or the managed/production database for fault injection.
const url = process.env["ZCU_REPLAY_TEST_DATABASE_URL"];
const address = `0x${"1".repeat(40)}`;
const block = (height: number): ReplayBlock => ({
  number: `0x${height}`,
  hash: height ? `0x${"a".repeat(64)}` : GENESIS_HASH,
  parentHash: height ? GENESIS_HASH : `0x${"0".repeat(64)}`,
  timestamp: `0x${height}`,
  miner: address,
  uncles: [],
  transactions: [],
});

test.skipIf(!url)(
  "real PostgreSQL session loss recovers at idle, archive fetch and both sides of COMMIT",
  async () => {
    if (!url) throw new Error("Disposable test database URL required");
    const parsed = new URL(url);
    if (
      !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      parsed.pathname !== "/zcu_replay_test"
    )
      throw new Error("Fault tests require a disposable localhost zcu_replay_test database");
    const admin = new pg.Pool({ connectionString: url, max: 2 });
    try {
      for (const phase of ["idle", "fetch", "before_commit", "after_commit"] as const) {
        const schema = `replay_test_${phase}`;
        await admin.query(`CREATE SCHEMA ${schema}`);
        const pool = new pg.Pool({
          connectionString: url,
          max: 2,
          connectionTimeoutMillis: 1000,
          query_timeout: 1000,
          options: `-c search_path=${schema}`,
        });
        pool.on("error", () => {});
        const setup = await pool.connect();
        await setup.query(
          "CREATE TABLE blocks (number bigint PRIMARY KEY,hash text UNIQUE NOT NULL)",
        );
        await setup.query(BALANCE_HISTORY_SCHEMA);
        await setup.query("INSERT INTO blocks VALUES (0,$1),(1,$2)", [
          block(0).hash,
          block(1).hash,
        ]);
        await saveHistoryBlock(setup, block(0), "digest", new Map([[address, "100"]]));
        setup.release();
        const shutdown = new AbortController();
        let runs = 0;
        const reasons: string[] = [];
        const server = Bun.serve({
          port: 0,
          fetch: async () => {
            await Bun.sleep(200);
            return Response.json({ ok: true });
          },
        });
        try {
          await withReplaySessions(
            pool,
            shutdown.signal,
            async (client, signal) => {
              runs++;
              const pid = (await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid"))
                .rows[0]?.pid;
              if (!pid) throw new Error("No disposable backend PID");
              // A second independent connection must not acquire this session's lock.
              const contender = await admin.connect();
              try {
                expect(
                  (
                    await contender.query<{ acquired: boolean }>(
                      `SELECT pg_try_advisory_lock(${REPLAY_LOCK}) AS acquired`,
                    )
                  ).rows[0]?.acquired,
                ).toBe(false);
              } finally {
                contender.release(true);
              }
              const checkpoint = (
                await client.query<{ number: string }>(
                  "SELECT number FROM balance_history_blocks ORDER BY number DESC LIMIT 1",
                )
              ).rows[0];
              if (runs > 1) {
                expect(Number(checkpoint?.number)).toBe(phase === "after_commit" ? 1 : 0);
                if (Number(checkpoint?.number) === 0)
                  await saveHistoryBlock(client, block(1), "digest", new Map([[address, "101"]]));
                expect(
                  (await client.query("SELECT number FROM balance_history_blocks ORDER BY number"))
                    .rows,
                ).toHaveLength(2);
                shutdown.abort();
                return;
              }
              if (phase === "idle" || phase === "fetch") {
                const pending =
                  phase === "fetch"
                    ? fetch(`http://127.0.0.1:${server.port}`, { signal }).then(
                        () => false,
                        () => true,
                      )
                    : null;
                await admin.query("SELECT pg_terminate_backend($1)", [pid]);
                if (pending) expect(await pending).toBe(true);
                else {
                  for (let i = 0; i < 50 && !signal.aborted; i++) await Bun.sleep(5);
                }
                expect(signal.aborted).toBe(true);
                return;
              }
              const wrapped = new Proxy(client, {
                get(target, property) {
                  if (property !== "query") return Reflect.get(target, property);
                  return async (sql: string, params?: unknown[]) => {
                    if (sql !== "COMMIT") return target.query(sql, params);
                    if (phase === "after_commit") await target.query("COMMIT");
                    await admin.query("SELECT pg_terminate_backend($1)", [pid]);
                    throw new Error("Connection terminated unexpectedly");
                  };
                },
              });
              await saveHistoryBlock(wrapped, block(1), "digest", new Map([[address, "101"]]));
            },
            (reason) => reasons.push(reason),
            5,
          );
          expect(runs).toBe(2);
          expect(reasons).toContain("DATABASE_SESSION_LOST");
          // The lock must also be released after the worker stops normally.
          const unlocked = await admin.connect();
          try {
            expect(
              (
                await unlocked.query<{ acquired: boolean }>(
                  `SELECT pg_try_advisory_lock(${REPLAY_LOCK}) AS acquired`,
                )
              ).rows[0]?.acquired,
            ).toBe(true);
          } finally {
            unlocked.release(true);
          }
        } finally {
          shutdown.abort();
          await server.stop(true);
          await pool.end();
          await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        }
      }
    } finally {
      await admin.end();
    }
  },
  30_000,
);

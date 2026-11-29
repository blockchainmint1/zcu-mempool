import { expect, test } from "bun:test";
import type pg from "pg";
import {
  initializeReplaySchema,
  REPLAY_SETUP_LIMITS,
  ReplaySetupError,
} from "./balance-replay-setup";

test("schema setup statement budget is 60 seconds", () => {
  expect(REPLAY_SETUP_LIMITS.statementMs).toBe(60_000);
});
test("schema setup lock budget is five seconds", () => {
  expect(REPLAY_SETUP_LIMITS.lockMs).toBe(5_000);
});
test("whole schema setup client wait is capped at 65 seconds", () => {
  expect(REPLAY_SETUP_LIMITS.clientMs).toBe(65_000);
});
test("every setup query retains the bounded driver timeout and commit follows completed DDL", async () => {
  const queries: Array<{ text: string; query_timeout: number }> = [];
  const client = {
    query: async (config: { text: string; query_timeout: number }) => {
      queries.push(config);
    },
  } as unknown as pg.PoolClient;
  await initializeReplaySchema(client, "SELECT 1;");
  expect(queries).toHaveLength(3);
  expect(queries[0]?.text).toContain("BEGIN;");
  expect(queries[1]?.text).toBe("SELECT 1;");
  expect(queries[2]?.text).toBe("COMMIT");
  let previous = 65_000;
  for (const query of queries) {
    expect(Number.isInteger(query.query_timeout)).toBe(true);
    expect(query.query_timeout).toBeGreaterThan(0);
    expect(query.query_timeout).toBeLessThanOrEqual(previous);
    previous = query.query_timeout;
  }
});
test("invalid setup limits never issue SQL", async () => {
  let queried = false;
  const client = {
    query: async () => {
      queried = true;
    },
  } as unknown as pg.PoolClient;
  await expect(
    initializeReplaySchema(client, "SELECT 1;", {
      ...REPLAY_SETUP_LIMITS,
      clientMs: 65_001,
    }),
  ).rejects.toBeInstanceOf(ReplaySetupError);
  expect(queried).toBe(false);
});
test("setup timeouts carry a redacted fatal classification", () => {
  for (const cause of [
    new Error("Query read timeout"),
    Object.assign(new Error("private SQL details"), { code: "57014" }),
    Object.assign(new Error("private SQL details"), { code: "55P03" }),
  ]) {
    expect(new ReplaySetupError(cause).reason).toBe("SCHEMA_SETUP_TIMEOUT");
    expect(new ReplaySetupError(cause).message).not.toContain("private SQL");
  }
  expect(new ReplaySetupError(new Error("invalid schema")).reason).toBe("SCHEMA_SETUP_FAILED");
});

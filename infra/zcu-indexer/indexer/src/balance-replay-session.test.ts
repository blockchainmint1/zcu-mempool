import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import type pg from "pg";
import { isConnectionFailure, withReplaySessions } from "./balance-replay-session";
import { ReplaySetupError } from "./balance-replay-setup";

test("fatal database session errors are distinguished from recoverable SQL failures", () => {
  expect(isConnectionFailure(Object.assign(new Error("terminated"), { code: "57P01" }))).toBe(true);
  expect(isConnectionFailure(new Error("Connection terminated unexpectedly"))).toBe(true);
  expect(isConnectionFailure(new Error("Client is not queryable"))).toBe(true);
  expect(isConnectionFailure(new Error("Query read timeout"))).toBe(true);
  expect(
    isConnectionFailure(Object.assign(new Error("statement timeout"), { code: "57014" })),
  ).toBe(false);
  expect(isConnectionFailure(Object.assign(new Error("lock timeout"), { code: "55P03" }))).toBe(
    false,
  );
});

function fakeClient(acquired = true) {
  const events = new EventEmitter();
  const calls: string[] = [];
  const releases: boolean[] = [];
  const client = Object.assign(events, {
    query: async (sql: string) => {
      calls.push(sql);
      return { rows: [{ acquired }] };
    },
    release: (destroy = false) => releases.push(destroy),
  }) as unknown as pg.PoolClient;
  return { client, calls, releases, events };
}

test("lost session cancels archive work, is discarded, and fresh session locks before checkpoint reads", async () => {
  const first = fakeClient();
  const second = fakeClient();
  const shutdown = new AbortController();
  let connects = 0;
  let savedCheckpoint = 0;
  const reports: string[] = [];
  await withReplaySessions(
    { connect: async () => (++connects === 1 ? first.client : second.client) },
    shutdown.signal,
    async (client, signal) => {
      await client.query("READ_PERSISTED_CHECKPOINT");
      if (client === first.client) {
        savedCheckpoint = 1; // Simulates a committed write whose response was lost.
        first.events.emit("error", new Error("terminated"));
        expect(signal.aborted).toBe(true);
      } else {
        expect(savedCheckpoint).toBe(1);
        expect(signal.aborted).toBe(false);
        shutdown.abort();
      }
    },
    (reason) => reports.push(reason),
    1,
  );
  expect(connects).toBe(2);
  expect(first.releases).toEqual([true]);
  expect(second.releases).toEqual([false]);
  expect(second.calls[0]).toContain("pg_try_advisory_lock(90031274)");
  expect(second.calls[1]).toBe("READ_PERSISTED_CHECKPOINT");
  expect(reports).toContain("DATABASE_SESSION_LOST");
});

test("a competing lock owner cannot execute replay or create schema", async () => {
  const held = fakeClient(false);
  const shutdown = new AbortController();
  let replayed = false;
  await withReplaySessions(
    { connect: async () => held.client },
    shutdown.signal,
    async () => {
      replayed = true;
    },
    (reason) => {
      expect(reason).toBe("REPLAY_LOCK_BUSY");
      shutdown.abort();
    },
    1,
  );
  expect(replayed).toBe(false);
  expect(held.calls).toHaveLength(1);
  expect(held.releases).toEqual([false]);
});

test("unusable query sessions reconnect, but invalid schema does not get hidden", async () => {
  const first = fakeClient();
  const second = fakeClient();
  const shutdown = new AbortController();
  let connects = 0;
  await withReplaySessions(
    { connect: async () => (++connects === 1 ? first.client : second.client) },
    shutdown.signal,
    async () => {
      if (connects === 1) throw new Error("Client is not queryable");
      shutdown.abort();
    },
    () => {},
    1,
  );
  expect(first.releases).toEqual([true]);
  expect(connects).toBe(2);
  const invalid = fakeClient();
  await expect(
    withReplaySessions(
      { connect: async () => invalid.client },
      new AbortController().signal,
      async () => {
        throw new Error("invalid schema");
      },
      () => {},
      1,
    ),
  ).rejects.toThrow("invalid schema");
  expect(invalid.releases).toEqual([false]);
});

test("fatal setup timeout stops once and destroys the session even after a socket error", async () => {
  for (const socketLost of [false, true]) {
    const fake = fakeClient();
    let connects = 0;
    const reports: string[] = [];
    await expect(
      withReplaySessions(
        {
          connect: async () => {
            connects++;
            return fake.client;
          },
        },
        new AbortController().signal,
        async () => {
          if (socketLost) fake.events.emit("error", new Error("Connection terminated"));
          throw new ReplaySetupError(new Error("Query read timeout"));
        },
        (reason) => reports.push(reason),
        1,
      ),
    ).rejects.toBeInstanceOf(ReplaySetupError);
    expect(connects).toBe(1);
    expect(reports).toEqual([]);
    expect(fake.releases).toEqual([true]);
  }
});

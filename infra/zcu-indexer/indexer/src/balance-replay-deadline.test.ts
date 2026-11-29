import { expect, test } from "bun:test";
import {
  replayDeadline,
  replayNetworkMs,
  replayPauseReason,
  replayStalls,
} from "./balance-replay-deadline";

test("replay network configuration retains 30s default and cannot exceed 5 minutes", () => {
  expect(replayNetworkMs(undefined)).toBe(30_000);
  expect(replayNetworkMs("300000")).toBe(300_000);
  for (const invalid of ["29999", "300001", "0", "abc", "Infinity", "60000.5"])
    expect(() => replayNetworkMs(invalid)).toThrow();
});

test("network phases share a cumulative deadline and classify timeouts explicitly", async () => {
  const budget = replayDeadline(new AbortController().signal, 60);
  try {
    await Bun.sleep(35);
    budget.setPhase("BALANCES");
    await Bun.sleep(35);
    expect(budget.signal.aborted).toBe(true);
    expect(budget.diagnostics().phase).toBe("BALANCES");
    expect(replayPauseReason(new Error("aborted"), budget.diagnostics().timedOut)).toBe(
      "NETWORK_DEADLINE_EXCEEDED",
    );
    expect(() => budget.signal.throwIfAborted()).toThrow();
  } finally {
    budget.close();
  }
});

test("session cancellation aborts remote work without mislabeling it as budget expiry", () => {
  const session = new AbortController();
  const budget = replayDeadline(session.signal, 1000);
  session.abort();
  expect(budget.signal.aborted).toBe(true);
  expect(budget.diagnostics().timedOut).toBe(false);
  budget.close();
});

test("elapsed-time persistence gate rejects an overdue timer even before its callback can run", () => {
  const budget = replayDeadline(new AbortController().signal, 10);
  const end = performance.now() + 20;
  while (performance.now() < end) {
    /* Deliberately prevent the timer callback from running. */
  }
  expect(budget.signal.aborted).toBe(false);
  expect(() => budget.finish()).toThrow();
  expect(budget.diagnostics().timedOut).toBe(true);
  budget.close();
});

test("finished network timings are frozen and do not include later database work", async () => {
  const budget = replayDeadline(new AbortController().signal, 1000);
  budget.setPhase("BALANCES");
  budget.finish();
  const measured = budget.diagnostics();
  await Bun.sleep(20);
  expect(budget.diagnostics()).toEqual(measured);
});

test("closed network budget cannot expire during separately bounded database writes", async () => {
  const budget = replayDeadline(new AbortController().signal, 10);
  budget.close();
  await Bun.sleep(20);
  expect(budget.signal.aborted).toBe(false);
});

test("three consecutive pauses at the same block report a stall and progress resets it", () => {
  const stalls = replayStalls();
  expect(stalls.pause(20)).toEqual({ attempts: 1, stalled: false });
  expect(stalls.pause(20)).toEqual({ attempts: 2, stalled: false });
  expect(stalls.pause(20)).toEqual({ attempts: 3, stalled: true });
  expect(stalls.pause(21)).toEqual({ attempts: 1, stalled: false });
  stalls.progress();
  expect(stalls.pause(21)).toEqual({ attempts: 1, stalled: false });
});

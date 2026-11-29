export const DEFAULT_REPLAY_NETWORK_MS = 30_000;
export const MAX_REPLAY_NETWORK_MS = 300_000;
export type ReplayPhase = "BLOCK_FETCH" | "TRACE" | "BALANCES" | "CANONICAL_RECHECK";

export function replayNetworkMs(value: string | undefined): number {
  if (value === undefined || value === "") return DEFAULT_REPLAY_NETWORK_MS;
  if (!/^\d+$/.test(value)) throw new Error("Invalid replay network budget");
  const ms = Number(value);
  if (!Number.isSafeInteger(ms) || ms < DEFAULT_REPLAY_NETWORK_MS || ms > MAX_REPLAY_NETWORK_MS)
    throw new Error("Replay network budget outside reviewed bounds");
  return ms;
}

/** One cumulative deadline for all remote phases; never reset it for another balance batch. */
export function replayDeadline(parent: AbortSignal, ms: number) {
  const controller = new AbortController();
  const started = performance.now();
  let phase: ReplayPhase = "BLOCK_FETCH";
  let phaseStarted = started;
  let ended: number | undefined;
  const phaseMs: Record<ReplayPhase, number> = {
    BLOCK_FETCH: 0,
    TRACE: 0,
    BALANCES: 0,
    CANONICAL_RECHECK: 0,
  };
  const timer = setTimeout(() => controller.abort(), ms);
  const signal = AbortSignal.any([parent, controller.signal]);
  const close = () => {
    clearTimeout(timer);
    if (ended === undefined) {
      ended = performance.now();
      phaseMs[phase] += Math.round(ended - phaseStarted);
    }
  };
  return {
    signal,
    setPhase(value: ReplayPhase) {
      const now = performance.now();
      phaseMs[phase] += Math.round(now - phaseStarted);
      phaseStarted = now;
      phase = value;
    },
    diagnostics() {
      return {
        phase,
        elapsedMs: Math.round((ended ?? performance.now()) - started),
        phaseMs: {
          ...phaseMs,
          [phase]:
            phaseMs[phase] +
            (ended === undefined ? Math.round(performance.now() - phaseStarted) : 0),
        },
        budgetMs: ms,
        timedOut: controller.signal.aborted,
      };
    },
    finish() {
      // Timers may be delayed by synchronous work or process suspension. Check elapsed
      // time independently before clearing the timer and authorizing persistence.
      if (performance.now() - started >= ms) controller.abort();
      signal.throwIfAborted();
      close();
    },
    close,
  };
}

export function replayPauseReason(error: unknown, timedOut: boolean): string {
  if (timedOut) return "NETWORK_DEADLINE_EXCEEDED";
  const message = error instanceof Error ? error.message : "";
  if (/limit|oversized|outside uint256/.test(message)) return "CAPACITY_LIMIT_REQUIRES_REVIEW";
  if (/genesis export|genesis|DAO|uncle/.test(message)) return "CONFIGURATION_REQUIRES_REVIEW";
  if (/checkpoint|Canonical|fork|canonical/.test(message)) return "CANONICAL_RETRY";
  if (/Trace|trace/.test(message)) return "TRACE_UNAVAILABLE";
  return "STATE_OR_DATABASE_UNAVAILABLE";
}

/** Saturating counter, reset only by actual progress or a different height. */
export function replayStalls() {
  let height = -1;
  let count = 0;
  return {
    pause(next: number) {
      count = next === height ? Math.min(count + 1, 1_000_000) : 1;
      height = next;
      return { attempts: count, stalled: count >= 3 };
    },
    progress() {
      height = -1;
      count = 0;
    },
  };
}

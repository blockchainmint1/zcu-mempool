export const MAX_BATCH = 50;
export const BATCH_CONCURRENCY = 8;
export const MAX_PENDING_LINES = 8;
export const MAX_CLIENTS = 512;
export const MAX_SUBSCRIPTIONS = 2000;

/** Bound both node work and waiters; exhaustion is an error, not an unbounded queue. */
export function boundedPool(maxActive = 4, maxPending = 32) {
  let active = 0;
  const pending: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (active >= maxActive) {
      if (pending.length >= maxPending) throw new Error("Server busy; retry shortly");
      await new Promise<void>((resolve) => pending.push(resolve));
    } else active++;
    try {
      return await work();
    } finally {
      const next = pending.shift();
      if (next) next();
      else active--;
    }
  };
}

export async function mapBounded<T, R>(
  values: T[],
  concurrency: number,
  work: (value: T) => Promise<R>,
): Promise<R[]> {
  const result: R[] = [];
  for (let i = 0; i < values.length; i += concurrency)
    result.push(...(await Promise.all(values.slice(i, i + concurrency).map(work))));
  return result;
}

export function feeTarget(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1008, Math.max(1, Math.trunc(value)));
}

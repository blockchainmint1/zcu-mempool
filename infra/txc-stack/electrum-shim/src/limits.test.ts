import { expect, test } from "bun:test";
import { boundedPool, mapBounded, feeTarget, MAX_BATCH } from "./limits";
test("wallet batches have a maximum of 50 calls", () => {
  expect(MAX_BATCH).toBe(50);
});
test("node concurrency and pending work are bounded and recover after failures", async () => {
  const run = boundedPool(1, 1);
  let release: () => void = () => {};
  const first = run(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const second = run(async () => 2);
  await expect(run(async () => 3)).rejects.toThrow("Server busy");
  release();
  await first;
  expect(await second).toBe(2);
  await expect(
    run(async () => {
      throw new Error("offline");
    }),
  ).rejects.toThrow("offline");
  expect(await run(async () => 4)).toBe(4);
});
test("batch execution never exceeds eight simultaneous requests", async () => {
  let active = 0,
    maximum = 0;
  const result = await mapBounded(
    Array.from({ length: 50 }, (_, i) => i),
    8,
    async (value) => {
      active++;
      maximum = Math.max(maximum, active);
      await Promise.resolve();
      active--;
      return value;
    },
  );
  expect(maximum).toBe(8);
  expect(result.length).toBe(50);
});
test("fee targets cannot create unbounded cache keys", () => {
  expect(feeTarget(Infinity)).toBe(1);
  expect(feeTarget(999999)).toBe(1008);
  expect(feeTarget(-1)).toBe(1);
});

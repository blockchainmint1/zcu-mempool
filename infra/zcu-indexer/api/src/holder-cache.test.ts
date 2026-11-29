import { expect, test } from "bun:test";
import { holderCache } from "./holder-cache";
test("summary and holder pages share one scan; reorg revisions invalidate it", async () => {
  const cache = holderCache<number>();
  let scans = 0;
  const load = async () => ++scans;
  expect(await Promise.all([cache("token", "h1", load), cache("token", "h1", load)])).toEqual([
    1, 1,
  ]);
  expect(await cache("token", "fork1", load)).toBe(2);
});
test("holder cache evicts beyond its fixed capacity and retries failures", async () => {
  const cache = holderCache<number>(1);
  let scans = 0;
  const load = async () => ++scans;
  await cache("a", "h", load);
  await cache("b", "h", load);
  expect(await cache("a", "h", load)).toBe(3);
  await expect(
    cache("a", "new", async () => {
      throw new Error("offline");
    }),
  ).rejects.toThrow("offline");
  expect(await cache("a", "new", load)).toBe(4);
});

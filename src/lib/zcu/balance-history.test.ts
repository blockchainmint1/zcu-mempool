import { describe, expect, test } from "bun:test";
import { balancePoint, balanceSampleHeights, DEFAULT_BALANCE_WINDOW } from "./balance-history";

describe("exact account balance samples", () => {
  test("initial balance requests use recent blocks rather than unavailable full history", () => {
    expect(DEFAULT_BALANCE_WINDOW).toBe("recent-blocks");
  });
  test("128-block coverage is bounded to 32 samples including both endpoints", () => {
    const heights = balanceSampleHeights(1000, 128);
    expect(heights).toHaveLength(32);
    expect(heights[0]).toBe(873);
    expect(heights.at(-1)).toBe(1000);
    expect(new Set(heights).size).toBe(32);
  });
  test("32-block view samples every block", () => {
    expect(balanceSampleHeights(100, 32)).toEqual(Array.from({ length: 32 }, (_, i) => 69 + i));
  });
  test("young chains never request negative or duplicate heights", () => {
    expect(balanceSampleHeights(2, 128)).toEqual([0, 1, 2]);
    expect(balanceSampleHeights(0, 128)).toEqual([0]);
  });
  test("a missing balance is never plotted as zero", () => {
    expect(balancePoint({ number: "0x1", timestamp: "0x2", hash: "0xabc" }, null)).toBeNull();
  });
  test("zero is real data and large rewards retain exact wei", () => {
    const header = { number: "0x1", timestamp: "0x2", hash: "0xabc" };
    expect(balancePoint(header, "0x0")?.balance).toBe("0");
    expect(balancePoint(header, "0xaf658132f3d0fcf3d476")?.balance).toBe(
      BigInt("0xaf658132f3d0fcf3d476").toString(),
    );
    expect(balancePoint(header, "0x1")?.blockHash).toBe("0xabc");
  });
});

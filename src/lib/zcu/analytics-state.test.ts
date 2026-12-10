import { expect, test } from "bun:test";
import { hasPositiveBaseFee, historyStatus, recentBlockTimes } from "./analytics-state";
import type { ZcuBlock } from "./types";
import { formatGwei } from "./format";

const block = (number: number, timestamp: number): ZcuBlock => ({
  number,
  timestamp,
  hash: `0x${number}`,
  parentHash: `0x${number - 1}`,
  miner: "0xminer",
  difficulty: "1",
  totalDifficulty: "1",
  gasUsed: 0,
  gasLimit: 30000000,
  baseFeePerGas: "0",
  size: 1000,
  txCount: 0,
  nonce: "0x0",
  extraData: "0x",
  stateRoot: "0x",
});

test("zero decimal base fee selects gas utilization; a positive fee stays a fee", () => {
  expect(hasPositiveBaseFee("0")).toBe(false);
  expect(hasPositiveBaseFee("000")).toBe(false);
  expect(hasPositiveBaseFee(null)).toBe(false);
  expect(hasPositiveBaseFee("1000000000")).toBe(true);
});

test("the live seven-wei base fee is not rounded into a false zero", () => {
  expect(formatGwei("7")).toBe("<0.0001 gwei");
  expect(formatGwei("0")).toBe("0 gwei");
});
test("119 live intervals requested as 7D are returned as recent blocks, not seven-day history", () => {
  const result = recentBlockTimes(
    Array.from({ length: 120 }, (_, i) => block(i, 1000 + i * 60)),
    "7d",
  );
  expect(result.window).toBe("blocks");
  expect(result.requestedWindow).toBe("7d");
  expect(result.source).toBe("live-node");
  expect(result.fallback).toBe(true);
  expect(result.sampledIntervals).toBe(119);
  expect(result.avgBlockTimeSec).toBe(60);
});
test("missing blocks never become fabricated single-block intervals", () => {
  const result = recentBlockTimes([block(1, 1000), block(3, 1120), block(4, 1180)], "30d");
  expect(result.sampledIntervals).toBe(1);
  expect(result.series[0]?.height).toBe(4);
});
test("history lag remains distinct from live node health and unavailable is not caught up", () => {
  expect(historyStatus(68470, { lastIndexedBlock: 68400 }).lagBlocks).toBe(70);
  expect(historyStatus(68470, { lastIndexedBlock: 68470 }).lagBlocks).toBe(0);
  expect(historyStatus(68470, null)).toEqual({
    available: false,
    tipHeight: 68470,
    lastIndexedBlock: null,
    lagBlocks: null,
    updatedAt: null,
  });
  expect(historyStatus(null, { lastIndexedBlock: 68400 }).lagBlocks).toBe(null);
});

test("the target block time is three minutes", async () => {
  const { ZCU_NETWORK } = await import("./network");
  expect(ZCU_NETWORK.blockTimeSec).toBe(180);
  const blocks = [0, 180, 360].map((timestamp, number) => ({ number, timestamp })) as never;
  expect(recentBlockTimes(blocks, "7d").targetBlockTimeSec).toBe(180);
});

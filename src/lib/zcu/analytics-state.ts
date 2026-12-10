import type { ZcuBlock, ZcuBlockTimes } from "./types";
import { ZCU_NETWORK } from "./network";

/** A bounded node sample never claims a requested historical window. */
export function recentBlockTimes(
  blocks: ZcuBlock[],
  requestedWindow: ZcuBlockTimes["window"],
): ZcuBlockTimes {
  const ordered = [...blocks].sort((a, b) => a.number - b.number);
  const series = ordered.slice(1).flatMap((block, i) => {
    const previous = ordered[i];
    if (!previous || block.number !== previous.number + 1) return [];
    const interval = block.timestamp - previous.timestamp;
    return interval >= 0 && interval < 86400
      ? [{ timestamp: block.timestamp, height: block.number, avg: interval }]
      : [];
  });
  const values = series.map((point) => point.avg);
  if (!values.length) throw new Error("No block intervals available");
  return {
    window: "blocks",
    requestedWindow,
    source: "live-node",
    fallback: true,
    targetBlockTimeSec: ZCU_NETWORK.blockTimeSec,
    avgBlockTimeSec: values.reduce((sum, value) => sum + value, 0) / values.length,
    fastestSec: Math.min(...values),
    slowestSec: Math.max(...values),
    sampledIntervals: values.length,
    series,
  };
}

export function hasPositiveBaseFee(baseFee: string | null): boolean {
  return baseFee !== null && /^\d+$/.test(baseFee) && BigInt(baseFee) > 0n;
}

export function historyStatus(
  tipHeight: number | null,
  checkpoint: { lastIndexedBlock: number; updatedAt?: string | null } | null,
) {
  if (
    !checkpoint ||
    !Number.isSafeInteger(checkpoint.lastIndexedBlock) ||
    checkpoint.lastIndexedBlock < -1
  ) {
    return {
      available: false,
      tipHeight,
      lastIndexedBlock: null,
      lagBlocks: null,
      updatedAt: null,
    };
  }
  return {
    available: true,
    tipHeight,
    lastIndexedBlock: checkpoint.lastIndexedBlock,
    lagBlocks: tipHeight === null ? null : Math.max(0, tipHeight - checkpoint.lastIndexedBlock),
    updatedAt: checkpoint.updatedAt ?? null,
  };
}

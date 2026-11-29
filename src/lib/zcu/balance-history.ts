/** Browser-safe shape and sampling rules. Values remain exact decimal wei strings. */
export interface BalancePoint {
  blockNumber: number;
  blockHash: string;
  timestamp: number;
  balance: string;
}

export type BalanceWindow = "recent-blocks" | "7d" | "30d" | "all";
export const DEFAULT_BALANCE_WINDOW: BalanceWindow = "recent-blocks";

export interface BalanceHistory {
  address: string;
  source: "live-node" | "indexer";
  window: BalanceWindow;
  requestedWindow?: BalanceWindow;
  requestedBlocks?: number;
  sampledBlocks: number;
  missingSamples: number;
  history: BalancePoint[];
  coverage?: {
    fromBlock: number;
    throughBlock: number;
    throughHash: string;
    indexedTip: number;
    lagBlocks: number;
    caughtUpToIndexer: boolean;
  };
}

export function balanceSampleHeights(tip: number, blocks: 32 | 128): number[] {
  const first = Math.max(0, tip - blocks + 1);
  const count = Math.min(32, tip - first + 1);
  if (count <= 1) return [tip];
  return Array.from({ length: count }, (_, i) =>
    Math.round(first + ((tip - first) * i) / (count - 1)),
  );
}

/** Never turn unavailable state into a zero balance. */
export function balancePoint(
  block: { number: string; hash: string; timestamp: string } | null,
  balance: string | null,
): BalancePoint | null {
  if (!block || !balance || !/^0x[0-9a-f]+$/i.test(balance)) return null;
  return {
    blockNumber: Number(BigInt(block.number)),
    blockHash: block.hash,
    timestamp: Number(BigInt(block.timestamp)),
    balance: BigInt(balance).toString(),
  };
}

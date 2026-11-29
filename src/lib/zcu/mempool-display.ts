import type { ZcuMempool } from "./types";

/** Only occupied price bands; shares describe sampled transactions, never predicted blocks. */
export function occupiedGasBands(mempool: ZcuMempool) {
  const total = mempool.buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  return mempool.buckets
    .filter((bucket) => bucket.count > 0)
    .sort((a, b) => b.minGwei - a.minGwei)
    .map((bucket) => ({ ...bucket, share: total > 0 ? (bucket.count / total) * 100 : 0 }));
}

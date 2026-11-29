import type { RawBlock, RawReceipt } from "./rpc.js";

/** Never advance a checkpoint across a missing, reordered or disconnected block. */
export function contiguousBlocks(raw: (RawBlock | null)[], from: number): RawBlock[] {
  const blocks: RawBlock[] = [];
  for (const block of raw) {
    if (!block || Number.parseInt(block.number, 16) !== from + blocks.length) break;
    const previous = blocks.at(-1);
    if (previous && block.parentHash !== previous.hash)
      throw new Error("Block batch changed chain; retry");
    blocks.push(block);
  }
  return blocks;
}

export function completeReceipts(blocks: RawBlock[], receipts: (RawReceipt | null)[]) {
  const byHash = new Map<string, RawReceipt>();
  for (const receipt of receipts) {
    if (receipt) byHash.set(receipt.transactionHash, receipt);
  }
  for (const block of blocks) {
    for (const tx of block.transactions) {
      const receipt = byHash.get(tx.hash);
      if (!receipt || !/^0x[0-9a-f]+$/i.test(receipt.gasUsed) || receipt.status == null) {
        throw new Error(
          `Missing or incomplete receipt ${tx.hash}; retrying without advancing checkpoint`,
        );
      }
      if (
        receipt.blockHash !== block.hash ||
        receipt.blockNumber !== block.number ||
        tx.blockHash !== block.hash ||
        Number.parseInt(tx.blockNumber ?? "", 16) !== Number.parseInt(block.number, 16)
      ) {
        throw new Error(`Transaction ${tx.hash} changed blocks; retry`);
      }
    }
  }
  return byHash;
}

/** Unknown node data is never evidence of a reorg. */
export function reorgTarget(
  heights: number[],
  stored: (string | null)[],
  chain: (RawBlock | null)[],
): number | null {
  for (let i = 0; i < heights.length; i++) {
    const height = heights[i];
    const block = chain[i];
    const hash = stored[i];
    if (height == null || !block || !hash || Number.parseInt(block.number, 16) !== height)
      return null;
    if (hash === block.hash) return height;
  }
  // No common ancestor in this window: do not guess a fork point.
  return null;
}

export function transactionAddresses(from: string, to: string | null): string[] {
  return [...new Set([from.toLowerCase(), ...(to ? [to.toLowerCase()] : [])])];
}

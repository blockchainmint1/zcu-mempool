import { describe, expect, test } from "bun:test";
import { contiguousBlocks, completeReceipts, reorgTarget, transactionAddresses } from "./integrity";
import type { RawBlock, RawReceipt } from "./rpc";

const block = (height: number, hash = `hash${height}`): RawBlock => ({
  number: `0x${height.toString(16)}`,
  hash,
  parentHash: `hash${height - 1}`,
  timestamp: "0x1",
  miner: "miner",
  difficulty: "0x1",
  totalDifficulty: "0x1",
  gasUsed: "0x0",
  gasLimit: "0x1",
  size: "0x1",
  nonce: "0x0",
  extraData: "0x",
  stateRoot: "root",
  transactions: [],
});
describe("index integrity", () => {
  test("a hole at height 2 cannot checkpoint height 3", () => {
    expect(contiguousBlocks([block(1), null, block(3)], 1).map((b) => b.number)).toEqual(["0x1"]);
  });
  test("a reordered block cannot advance the checkpoint", () => {
    expect(contiguousBlocks([block(2), block(1)], 1)).toEqual([]);
  });
  test("missing receipts reject the entire indexed prefix", () => {
    const b = block(1);
    b.transactions = [
      {
        hash: "tx1",
        blockNumber: "0x1",
        blockHash: b.hash,
        transactionIndex: "0x0",
        from: "a",
        to: "b",
        value: "0x0",
        gasPrice: "0x1",
        gas: "0x1",
        nonce: "0x0",
        input: "0x",
      },
    ];
    expect(() => completeReceipts([b], [null])).toThrow("Missing or incomplete receipt");
    const r: RawReceipt = {
      transactionHash: "tx1",
      blockHash: b.hash,
      blockNumber: b.number,
      status: "0x1",
      gasUsed: "0x1",
      contractAddress: null,
      logs: [],
    };
    expect(completeReceipts([b], [r]).get("tx1")).toEqual(r);
    expect(() => completeReceipts([b], [{ ...r, blockHash: "fork" }])).toThrow("changed blocks");
  });
  test("an unavailable or behind node never triggers rollback", () => {
    expect(reorgTarget([3, 2, 1], ["hash3", "hash2", "hash1"], [null, null, null])).toBeNull();
    expect(reorgTarget([3, 2], ["hash3", "hash2"], [null, block(2)])).toBeNull();
  });
  test("confirmed divergence rolls back to the common ancestor", () => {
    expect(reorgTarget([3, 2], ["hash3", "hash2"], [block(3, "fork3"), block(2)])).toBe(2);
    expect(reorgTarget([3], ["hash3"], [block(3, "fork3")])).toBeNull();
  });
  test("self-transfers count once per address", () => {
    expect(transactionAddresses("0xABC", "0xabc")).toEqual(["0xabc"]);
  });
});

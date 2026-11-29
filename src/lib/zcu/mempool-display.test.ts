import { describe, expect, test } from "bun:test";
import { occupiedGasBands } from "./mempool-display";

describe("gas-band presentation", () => {
  test("97 sampled transactions in one band do not create five empty tiles", () => {
    const bands = occupiedGasBands({
      pending: 97,
      queued: 0,
      txs: [],
      buckets: [
        { minGwei: 0, maxGwei: 1, count: 0, gasTotal: 0 },
        { minGwei: 40, maxGwei: 100, count: 97, gasTotal: 2170000 },
        { minGwei: 100, maxGwei: null, count: 0, gasTotal: 0 },
      ],
    });
    expect(bands).toEqual([
      { minGwei: 40, maxGwei: 100, count: 97, gasTotal: 2170000, share: 100 },
    ]);
  });
  test("occupied bands preserve open-ended prices and actual sampled shares", () => {
    const bands = occupiedGasBands({
      pending: 4,
      queued: 0,
      txs: [],
      buckets: [
        { minGwei: 1, maxGwei: 5, count: 1, gasTotal: 21000 },
        { minGwei: 100, maxGwei: null, count: 3, gasTotal: 63000 },
      ],
    });
    expect(bands.map((band) => [band.minGwei, band.maxGwei, band.share])).toEqual([
      [100, null, 75],
      [1, 5, 25],
    ]);
  });
});

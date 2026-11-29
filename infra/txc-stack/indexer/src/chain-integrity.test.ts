import { expect, test } from "bun:test";
import { confirmedMismatch, canonicalHeight } from "./chain-integrity";
test("unavailable TEXITcoin blocks never trigger rollback", () => {
  expect(() => confirmedMismatch("a", null)).toThrow("keeping local history");
  expect(confirmedMismatch("a", "a")).toBe(false);
  expect(confirmedMismatch("a", "b")).toBe(true);
});
test("confirmation heights come from the block hash, not the lagging indexer tip", async () => {
  expect(await canonicalHeight("hash", 100, async () => ({ height: 110 }))).toBe(100);
  expect(await canonicalHeight("newhash", undefined, async () => ({ height: 110 }))).toBe(110);
});

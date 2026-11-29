import { expect, test } from "bun:test";
import { assertExactReplayAcceptance } from "./balance-history-acceptance";
import { GENESIS_HASH, type ReplayBlock } from "./balance-history-core";

const miner = `0x${"1".repeat(40)}`;
const payer = `0x${"2".repeat(40)}`;
const contract = `0x${"3".repeat(40)}`;
const child = `0x${"4".repeat(40)}`;
const hidden = `0x${"5".repeat(40)}`;
const block: ReplayBlock = {
  number: "0x1",
  hash: `0x${"a".repeat(64)}`,
  parentHash: GENESIS_HASH,
  timestamp: "0x1",
  miner,
  uncles: [],
  transactions: [{ hash: `0x${"b".repeat(64)}`, from: payer, to: contract }],
};
const root = { type: "CALL", from: payer, to: contract };

test("exact acceptance includes miner rewards and failed-transaction fee payer without a reward formula", () => {
  const expected = new Map([
    [miner, "123456789012345678901"],
    [payer, "9"],
  ]);
  expect(() =>
    assertExactReplayAcceptance(
      block,
      [{ result: { ...root, error: "execution reverted" } }],
      expected,
      expected,
    ),
  ).not.toThrow();
  expect(() =>
    assertExactReplayAcceptance(
      block,
      [{ result: root }],
      expected,
      new Map([
        [miner, "123456789012345678902"],
        [payer, "9"],
      ]),
    ),
  ).toThrow("closing balance");
});

test("offsetting omitted account changes cannot pass acceptance merely because total deltas cancel", () => {
  const expected = new Map([
    [contract, "9"],
    [hidden, "11"],
  ]);
  expect(() => assertExactReplayAcceptance(block, [{ result: root }], expected, expected)).toThrow(
    "coverage",
  );
});

test("creation and legacy self-beneficiary destruction are verified through exact closing states", () => {
  const traces = [
    {
      result: {
        ...root,
        calls: [
          { type: "CREATE2", from: contract, to: child },
          { type: "SELFDESTRUCT", from: child, to: child },
        ],
      },
    },
  ];
  const expected = new Map([
    [child, "0"],
    [contract, "27"],
  ]);
  expect(() => assertExactReplayAcceptance(block, traces, expected, expected)).not.toThrow();
  expect(() =>
    assertExactReplayAcceptance(block, traces, expected, new Map([[contract, "27"]])),
  ).toThrow("balance");
});

test("empty-block reward and independently known burn-adjusted state need no fees-as-issuance assumption", () => {
  const expected = new Map([[miner, "42"]]);
  expect(() =>
    assertExactReplayAcceptance({ ...block, transactions: [] }, [], expected, expected),
  ).not.toThrow();
  const feeStates = new Map([
    [miner, "43"],
    [payer, "3"],
  ]);
  expect(() =>
    assertExactReplayAcceptance(block, [{ result: root }], feeStates, feeStates),
  ).not.toThrow();
  expect(() =>
    assertExactReplayAcceptance(block, [{ result: root }], new Map(), feeStates),
  ).toThrow("missing");
});

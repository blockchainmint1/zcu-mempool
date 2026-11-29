import { expect, test } from "bun:test";
import { formatTokenAmount } from "./format";
test("18-decimal token transfers are scaled without floating-point precision loss", () => {
  expect(formatTokenAmount("123456789012345678901234567890", 18)).toBe("123,456,789,012.345678");
  expect(formatTokenAmount("1000000000000000000", 18)).toBe("1");
});
test("unknown token decimals preserve the raw integer above 2^53", () => {
  expect(formatTokenAmount("9007199254740993", null)).toBe("9,007,199,254,740,993");
});

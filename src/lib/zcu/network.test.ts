import { expect, test } from "bun:test";
import { ZCU_NETWORK } from "./network";

test("ZCU mainnet wallet identity matches verified decimal and hexadecimal chain IDs", () => {
  expect(ZCU_NETWORK.chainId).toBe(90031273);
  expect(ZCU_NETWORK.chainIdHex).toBe("0x55dc4a9");
  expect(BigInt(ZCU_NETWORK.chainIdHex)).toBe(BigInt(ZCU_NETWORK.chainId));
});

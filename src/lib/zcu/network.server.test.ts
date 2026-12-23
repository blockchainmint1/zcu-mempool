import { afterEach, describe, expect, test } from "bun:test";
import { getChainInfo } from "./chain";
import { ZCU_NETWORK } from "./network";
import { expectedChainId } from "./network.server";

const originalChainId = process.env["ZCU_CHAIN_ID"];
const originalFetch = globalThis.fetch;

function mockChainNode(chainId = ZCU_NETWORK.chainIdHex) {
  globalThis.fetch = (async () => {
    return new Response(
      JSON.stringify([
        { jsonrpc: "2.0", id: 0, result: chainId },
        {
          jsonrpc: "2.0",
          id: 1,
          result: { number: "0x1", hash: "0xabc", timestamp: "0x2" },
        },
        { jsonrpc: "2.0", id: 2, result: "0x1" },
        { jsonrpc: "2.0", id: 3, result: "0x0" },
        { jsonrpc: "2.0", id: 4, result: false },
      ]),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as unknown as typeof fetch;
}

describe("configured ZCU chain identity", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalChainId === undefined) delete process.env["ZCU_CHAIN_ID"];
    else process.env["ZCU_CHAIN_ID"] = originalChainId;
  });

  test("the verified mainnet ID remains the default", () => {
    delete process.env["ZCU_CHAIN_ID"];
    expect(expectedChainId()).toBe(90031273);
  });

  test("an invalid configured chain ID is rejected", () => {
    process.env["ZCU_CHAIN_ID"] = "not-a-number";
    expect(() => expectedChainId()).toThrow("ZCU_CHAIN_ID must be a positive integer");
  });

  test("chain status accepts the configured chain ID reported by the node", async () => {
    process.env["ZCU_CHAIN_ID"] = "90031273";
    mockChainNode();
    expect((await getChainInfo()).chainId).toBe(90031273);
  });

  test("chain status rejects a node reporting a different chain ID", async () => {
    process.env["ZCU_CHAIN_ID"] = "1";
    mockChainNode();
    await expect(getChainInfo()).rejects.toThrow(
      "Connected node reports chain 90031273; expected ZCU_CHAIN_ID 1",
    );
  });
});

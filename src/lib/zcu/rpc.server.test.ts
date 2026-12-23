import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ZCU_RPC_FALLBACK } from "./network";
import { rpc, rpcBatch } from "./rpc.server";

const RPC_ENV_KEYS = ["ZCU_RPC_URL", "ZCU_RPC_USER", "ZCU_RPC_PASS"] as const;
const originalEnv = Object.fromEntries(RPC_ENV_KEYS.map((key) => [key, process.env[key]]));
const originalFetch = globalThis.fetch;

type CapturedRequest = { url: string; headers: Headers };

function captureRpcRequests(response: unknown = { jsonrpc: "2.0", id: 1, result: "0x1" }) {
  const requests: CapturedRequest[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), headers: new Headers(init?.headers) });
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return requests;
}

describe("ZCU RPC authentication", () => {
  beforeEach(() => {
    for (const key of RPC_ENV_KEYS) delete process.env[key];
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    for (const key of RPC_ENV_KEYS) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  test("a configured node receives Basic auth when both credentials are set", async () => {
    process.env["ZCU_RPC_URL"] = "https://private-node.example.invalid";
    process.env["ZCU_RPC_USER"] = "test-user";
    process.env["ZCU_RPC_PASS"] = "test-pass";
    const requests = captureRpcRequests();

    await rpc("eth_blockNumber");

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe("https://private-node.example.invalid");
    expect(requests[0]?.headers.get("authorization")).toBe(
      `Basic ${btoa("test-user:test-pass")}`,
    );
  });

  test("no Authorization header is sent when either credential is missing", async () => {
    process.env["ZCU_RPC_URL"] = "https://private-node.example.invalid";
    process.env["ZCU_RPC_USER"] = "test-user";
    const requests = captureRpcRequests();

    await rpc("eth_blockNumber");
    delete process.env["ZCU_RPC_USER"];
    process.env["ZCU_RPC_PASS"] = "test-pass";
    await rpc("eth_blockNumber");

    expect(requests).toHaveLength(2);
    expect(requests[0]?.headers.has("authorization")).toBe(false);
    expect(requests[1]?.headers.has("authorization")).toBe(false);
  });

  test("credentials are never sent to the public fallback", async () => {
    process.env["ZCU_RPC_USER"] = "test-user";
    process.env["ZCU_RPC_PASS"] = "test-pass";
    const requests = captureRpcRequests();

    await rpc("eth_blockNumber");

    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe(ZCU_RPC_FALLBACK);
    expect(requests[0]?.headers.has("authorization")).toBe(false);
  });

  test("batched RPC requests use the same configured-node authentication", async () => {
    process.env["ZCU_RPC_URL"] = "https://private-node.example.invalid";
    process.env["ZCU_RPC_USER"] = "test-user";
    process.env["ZCU_RPC_PASS"] = "test-pass";
    const requests = captureRpcRequests([{ jsonrpc: "2.0", id: 0, result: "0x1" }]);

    await rpcBatch([{ method: "eth_blockNumber" }]);

    expect(requests).toHaveLength(1);
    expect(requests[0]?.headers.get("authorization")).toBe(
      `Basic ${btoa("test-user:test-pass")}`,
    );
  });
});

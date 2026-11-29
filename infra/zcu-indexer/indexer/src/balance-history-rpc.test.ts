import { expect, test } from "bun:test";
import { archiveClient } from "./balance-history-rpc";

test("archive replay rejects the public node instead of silently loading it", () => {
  expect(() => archiveClient("https://node-zcu.honest.money")).toThrow("live public node");
});

test("archive reads reorder by ID, pin canonical hashes and reject partial balances", async () => {
  let bad = false;
  const server = Bun.serve({
    port: 0,
    fetch: async (request) => {
      const calls = (await request.json()) as Array<{ id: number; params: unknown[] }>;
      for (const call of calls)
        expect(call.params[1]).toEqual({ blockHash: "hash", requireCanonical: true });
      return Response.json(
        bad
          ? [{ id: 0, error: { code: -32000 } }]
          : calls.map((call) => ({ id: call.id, result: `0x${call.id + 1}` })).reverse(),
      );
    },
  });
  try {
    const client = archiveClient(`http://127.0.0.1:${server.port}`);
    expect(await client.balances(["a", "b"], "hash", AbortSignal.timeout(1000))).toEqual([
      "0x1",
      "0x2",
    ]);
    bad = true;
    await expect(client.balances(["a", "b"], "hash", AbortSignal.timeout(1000))).rejects.toThrow(
      "Incomplete",
    );
  } finally {
    await server.stop(true);
  }
});

test("private bearer authentication requires HTTPS and refuses embedded URL credentials", () => {
  expect(() => archiveClient("http://127.0.0.1", "test-token")).toThrow("HTTPS");
  expect(() => archiveClient("https://user:pass@example.invalid")).toThrow("credentials");
  expect(() => archiveClient("https://example.invalid", "bad\ntoken")).toThrow("token");
  expect(() => archiveClient("https://example.invalid", "x".repeat(4097))).toThrow("token");
});

test("archive bearer header is optional, stays on the configured origin, and redirects are forbidden", async () => {
  const originalFetch = globalThis.fetch;
  const observed: Array<{
    url: string;
    authorization: string | null;
    redirect: string | undefined;
  }> = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    observed.push({
      url: String(input),
      authorization: new Headers(init?.headers).get("Authorization"),
      redirect: init?.redirect,
    });
    return Response.json({ result: "0x1" });
  }) as typeof fetch;
  try {
    await archiveClient("https://archive.example.invalid", "fixture-only-token").call(
      "eth_chainId",
      [],
      AbortSignal.timeout(1000),
    );
    await archiveClient("https://archive.example.invalid").call(
      "eth_chainId",
      [],
      AbortSignal.timeout(1000),
    );
    expect(observed).toEqual([
      {
        url: "https://archive.example.invalid",
        authorization: "Bearer fixture-only-token",
        redirect: "error",
      },
      { url: "https://archive.example.invalid", authorization: null, redirect: "error" },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("real HTTP redirects are not followed even without authentication", async () => {
  let destinationRequests = 0;
  const destination = Bun.serve({
    port: 0,
    fetch: () => {
      destinationRequests++;
      return Response.json({ result: "0x1" });
    },
  });
  const redirect = Bun.serve({
    port: 0,
    fetch: () => Response.redirect(`http://127.0.0.1:${destination.port}`),
  });
  try {
    await expect(
      archiveClient(`http://127.0.0.1:${redirect.port}`).call(
        "eth_chainId",
        [],
        AbortSignal.timeout(1000),
      ),
    ).rejects.toThrow();
    expect(destinationRequests).toBe(0);
  } finally {
    await redirect.stop(true);
    await destination.stop(true);
  }
});

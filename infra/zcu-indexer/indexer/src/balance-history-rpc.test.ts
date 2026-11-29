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

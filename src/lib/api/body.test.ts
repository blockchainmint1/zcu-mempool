import { expect, test } from "bun:test";
import { boundedJson, boundedText } from "./body";
test("oversized verification bodies are rejected before forwarding", async () => {
  const request = new Request("https://mempool.zerochill.com/api/v1/verify", {
    method: "POST",
    body: JSON.stringify({ source: "x".repeat(100) }),
  });
  await expect(boundedJson(request, 50)).rejects.toThrow("Body too large");
});
test("verification JSON must be an object, not null or an array", async () => {
  for (const body of ["null", "[]"])
    await expect(
      boundedJson(
        new Request("https://mempool.zerochill.com/api/v1/verify", { method: "POST", body }),
      ),
    ).rejects.toThrow("JSON object");
});
test("form bodies are cut off by byte count while streaming", async () => {
  let pulled = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += 1;
      controller.enqueue(new TextEncoder().encode("é".repeat(20)));
    },
  });
  const request = new Request("https://mempool.zerochill.com/api", {
    method: "POST",
    body: stream,
    duplex: "half",
  } as RequestInit);
  await expect(boundedText(request, 100)).rejects.toThrow("Body too large");
  expect(pulled).toBeLessThan(10);
  const small = new Request("https://mempool.zerochill.com/api", { method: "POST", body: "a=1" });
  expect(await boundedText(small, 100)).toBe("a=1");
});

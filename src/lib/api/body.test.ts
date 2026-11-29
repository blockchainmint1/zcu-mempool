import { expect, test } from "bun:test";
import { boundedJson } from "./body";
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

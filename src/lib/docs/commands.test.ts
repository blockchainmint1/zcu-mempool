import { expect, test } from "bun:test";
import { restCommand } from "./commands";
test("copied commands preserve origin ports and replace only path parameters", () => {
  expect(restCommand("http://localhost:8080", "/api/v1/chain", "GET")).toBe(
    "curl -s 'http://localhost:8080/api/v1/chain'",
  );
  expect(restCommand("https://mempool.zerochill.com", "/api/v1/block/:id", "GET")).toBe(
    "curl -s 'https://mempool.zerochill.com/api/v1/block/<id>'",
  );
});

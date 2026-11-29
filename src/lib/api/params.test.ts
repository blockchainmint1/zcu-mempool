import { expect, test } from "bun:test";
import { intParam, validBlockId, blockPage } from "./params";
import { errorResponse, jsonResponse } from "./cors";
test("invalid counts use the default rather than an empty healthy page", () => {
  expect(intParam("abc", 15, 1, 100)).toBe(15);
  expect(intParam("Infinity", 120, 10, 500)).toBe(120);
  expect(intParam("900", 15, 1, 100)).toBe(100);
});
test("a 400-digit block id is rejected before conversion", () => {
  expect(validBlockId("9".repeat(400))).toBe(false);
  expect(validBlockId("42")).toBe(true);
});
test("future block pages use the live tip and five-second cache", () => {
  expect(blockPage(100, 42)).toEqual({ start: 42, cacheSeconds: 5 });
  expect(blockPage(40, 42)).toEqual({ start: 40, cacheSeconds: 300 });
});
test("outages are never stored in a shared cache", () => {
  expect(errorResponse("unavailable", 502).headers.get("Cache-Control")).toBe("no-store");
  expect(
    jsonResponse(
      {},
      { status: 503, headers: { "Cache-Control": "public, max-age=300" } },
    ).headers.get("Cache-Control"),
  ).toBe("no-store");
});

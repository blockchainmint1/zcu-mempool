import { expect, test } from "bun:test";
import { compileAdmission } from "./verification-limits";
test("only one compilation is admitted and the gate recovers after termination", () => {
  const gate = compileAdmission();
  expect(gate.acquire()).toBe(true);
  expect(gate.acquire()).toBe(false);
  gate.release();
  expect(gate.acquire()).toBe(true);
});

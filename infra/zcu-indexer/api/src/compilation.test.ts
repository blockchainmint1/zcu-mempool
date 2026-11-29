import { expect, test } from "bun:test";
import { encode } from "cbor-x";
import solc from "solc";
import { prepareCompilation, stripMetadata, bytecodeMatches } from "./compilation";

test("only validated Solidity CBOR metadata is excluded from the comparison", () => {
  const metadata = Buffer.from(encode({ solc: new Uint8Array([0, 8, 28]) })).toString("hex");
  const suffix = metadata + (metadata.length / 2).toString(16).padStart(4, "0");
  expect(stripMetadata("0x60016002" + suffix)).toBe("60016002");
  expect(bytecodeMatches("60016002", "60026002")).toBe(false);
  expect(stripMetadata("600160020001")).toBe("600160020001");
});
test("immutables may differ only inside compiler-declared ranges", () => {
  expect(bytecodeMatches("600100006002", "6001ffff6002", { "1": [{ start: 2, length: 2 }] })).toBe(
    true,
  );
  expect(bytecodeMatches("600100006002", "6001ffff6003", { "1": [{ start: 2, length: 2 }] })).toBe(
    false,
  );
  expect(bytecodeMatches("6001", "ffff", { "1": [{ start: 10, length: 2 }] })).toBe(false);
});
test("standard JSON preserves multi-file sources, viaIR, libraries and metadata settings", () => {
  const prepared = prepareCompilation({
    source: JSON.stringify({
      language: "Solidity",
      sources: {
        "A.sol": { content: "pragma solidity ^0.8.0; contract A {}" },
        "B.sol": { content: "pragma solidity ^0.8.0; contract B {}" },
      },
      settings: {
        viaIR: true,
        libraries: { "A.sol": { L: "0x" + "1".repeat(40) } },
        metadata: { bytecodeHash: "none" },
      },
    }),
  });
  expect(Object.keys(prepared.sources)).toEqual(["A.sol", "B.sol"]);
  expect(prepared.settings["viaIR"]).toBe(true);
  expect(prepared.settings["metadata"]).toEqual({ bytecodeHash: "none" });
  expect(() =>
    prepareCompilation({
      source: JSON.stringify({
        language: "Solidity",
        sources: { "A.sol": { urls: ["https://invalid"] } },
      }),
    }),
  ).toThrow("inline content");
});
test("real Solidity compilation verifies executable code and rejects a changed opcode", () => {
  const prepared = prepareCompilation({
    source:
      "pragma solidity ^0.8.0; contract Example { uint public immutable value; constructor(uint v) { value = v; } }",
  });
  const compiler = solc as unknown as { compile(input: string): string };
  const output = JSON.parse(compiler.compile(JSON.stringify(prepared)));
  const code = output.contracts["contract.sol"]["Example"].evm.deployedBytecode;
  expect(bytecodeMatches(code.object, code.object, code.immutableReferences)).toBe(true);
  expect(bytecodeMatches(code.object, "ff" + code.object.slice(2), code.immutableReferences)).toBe(
    false,
  );
});

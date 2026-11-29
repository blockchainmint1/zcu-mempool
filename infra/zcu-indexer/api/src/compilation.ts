import { decode } from "cbor-x";

export interface CompilationRequest {
  source: string;
  optimization?: boolean;
  optimizationRuns?: number;
  evmVersion?: string | null;
}

export function prepareCompilation(input: CompilationRequest) {
  let sources: Record<string, { content: string }>;
  let settings: Record<string, unknown>;
  if (input.source.trimStart().startsWith("{")) {
    const standard = JSON.parse(input.source) as {
      language?: string;
      sources?: Record<string, { content?: unknown }>;
      settings?: Record<string, unknown>;
    };
    if (
      standard.language !== "Solidity" ||
      !standard.sources ||
      !Object.keys(standard.sources).length ||
      Object.keys(standard.sources).length > 100
    )
      throw new Error("Invalid Solidity standard JSON sources");
    sources = {};
    for (const [path, source] of Object.entries(standard.sources)) {
      if (typeof source.content !== "string" || path.length > 256)
        throw new Error("All sources must have inline content; remote imports are not supported");
      sources[path] = { content: source.content };
    }
    settings = { ...standard.settings };
  } else {
    sources = { "contract.sol": { content: input.source } };
    settings = {
      optimizer: { enabled: !!input.optimization, runs: input.optimizationRuns ?? 200 },
      ...(input.evmVersion ? { evmVersion: input.evmVersion } : {}),
    };
  }
  settings["outputSelection"] = {
    "*": {
      "*": [
        "abi",
        "evm.deployedBytecode.object",
        "evm.deployedBytecode.immutableReferences",
        "evm.deployedBytecode.linkReferences",
      ],
    },
  };
  return { language: "Solidity", sources, settings };
}

export function stripMetadata(code: string): string {
  const hex = code.replace(/^0x/, "").toLowerCase();
  if (!/^[0-9a-f]*$/.test(hex) || hex.length < 8) return hex;
  const len = Number.parseInt(hex.slice(-4), 16);
  const cut = hex.length - (len + 2) * 2;
  if (len <= 0 || cut <= 0) return hex;
  try {
    const metadata = decode(Buffer.from(hex.slice(cut, -4), "hex")) as unknown;
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return hex;
    const keys = Object.keys(metadata);
    if (
      !keys.length ||
      !keys.every((key) => ["ipfs", "bzzr0", "bzzr1", "solc", "experimental"].includes(key))
    )
      return hex;
    return hex.slice(0, cut);
  } catch {
    return hex;
  }
}

export function bytecodeMatches(
  compiled: string,
  deployed: string,
  immutableReferences: Record<string, { start: number; length: number }[]> = {},
): boolean {
  let want = stripMetadata(compiled);
  let got = stripMetadata(deployed);
  if (!want || !/^[0-9a-f]+$/.test(want) || want.length !== got.length) return false;
  for (const refs of Object.values(immutableReferences)) {
    for (const ref of refs) {
      if (
        !Number.isSafeInteger(ref.start) ||
        !Number.isSafeInteger(ref.length) ||
        ref.start < 0 ||
        ref.length <= 0 ||
        (ref.start + ref.length) * 2 > want.length
      )
        return false;
      const start = ref.start * 2,
        end = (ref.start + ref.length) * 2;
      want = want.slice(0, start) + "0".repeat(end - start) + want.slice(end);
      got = got.slice(0, start) + "0".repeat(end - start) + got.slice(end);
    }
  }
  return want === got;
}

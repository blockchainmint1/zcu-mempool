// Solidity source verification.
//
// The submitter sends source + exact compiler settings; we compile with the
// matching solc release and compare the produced runtime bytecode against the
// code actually deployed on chain. Only an exact match (after stripping the
// trailing CBOR metadata, which encodes source paths and is allowed to differ)
// is accepted, so a verified contract really is the code that runs.

import type pg from "pg";
import { prepareCompilation, bytecodeMatches } from "./compilation.js";

const RPC_URL = process.env["ZCU_RPC_URL"] ?? "https://node-zcu.honest.money";
const COMPILER_LIST_URL = "https://binaries.soliditylang.org/bin/list.json";
const MAX_SOURCE_BYTES = 500_000;

type Pool = pg.Pool;

export interface VerifyInput {
  address: string;
  name: string;
  compilerVersion: string; // e.g. v0.8.24+commit.e11b9ed9
  source: string;
  optimization?: boolean;
  optimizationRuns?: number;
  evmVersion?: string | null;
  license?: string | null;
  constructorArguments?: string | null;
}

export class VerifyError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

async function getDeployedCode(address: string): Promise<string> {
  const res = await fetch(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_getCode",
      params: [address, "latest"],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new VerifyError(`Node returned HTTP ${res.status}`);
  const out = (await res.json()) as { result?: string; error?: { message: string } };
  if (out.error) throw new VerifyError(out.error.message);
  return out.result ?? "0x";
}

let compilerList: { value: { versions: string[] }; at: number } | null = null;
let listPending: Promise<{ versions: string[] }> | null = null;
export async function listCompilers(): Promise<{ versions: string[] }> {
  if (compilerList && Date.now() - compilerList.at < 3_600_000) return compilerList.value;
  if (listPending) return listPending;
  listPending = fetchCompilerList().finally(() => {
    listPending = null;
  });
  return listPending;
}
async function fetchCompilerList(): Promise<{ versions: string[] }> {
  const res = await fetch(COMPILER_LIST_URL, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new VerifyError("Could not fetch the compiler list");
  const list = (await res.json()) as { builds?: { longVersion: string; prerelease?: string }[] };
  const versions = (list.builds ?? [])
    .filter((b) => !b.prerelease)
    .map((b) => "v" + b.longVersion)
    .reverse();
  compilerList = { value: { versions }, at: Date.now() };
  return compilerList.value;
}

export async function getContract(pool: Pool, address: string) {
  const { rows } = await pool.query(
    `SELECT address, name, compiler_version, evm_version, optimization,
            optimization_runs, license, source_code, abi, constructor_arguments,
            compiler_settings, verified_at
       FROM contracts WHERE address = $1`,
    [address],
  );
  const r = rows[0];
  if (!r) return { address, verified: false as const };
  return {
    address: r.address,
    verified: true as const,
    name: r.name,
    compilerVersion: r.compiler_version,
    evmVersion: r.evm_version,
    optimization: r.optimization,
    optimizationRuns: r.optimization_runs,
    license: r.license,
    sourceCode: r.source_code,
    abi: r.abi,
    constructorArguments: r.constructor_arguments,
    verifiedAt: r.verified_at,
  };
}

export async function verifyContract(pool: Pool, input: VerifyInput) {
  const address = input.address.toLowerCase();

  if (!/^0x[0-9a-f]{40}$/.test(address)) throw new VerifyError("Invalid address");
  if (!input.source || Buffer.byteLength(input.source) > MAX_SOURCE_BYTES) {
    throw new VerifyError("Source is empty or too large");
  }
  if (!/^v\d+\.\d+\.\d+\+commit\.[0-9a-f]+$/.test(input.compilerVersion)) {
    throw new VerifyError("Compiler version must look like v0.8.24+commit.e11b9ed9");
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(input.name)) throw new VerifyError("Invalid contract name");
  if (
    !Number.isSafeInteger(input.optimizationRuns ?? 200) ||
    (input.optimizationRuns ?? 200) < 0 ||
    (input.optimizationRuns ?? 200) > 1_000_000
  )
    throw new VerifyError("Invalid optimizer runs");
  if (!(await listCompilers()).versions.includes(input.compilerVersion))
    throw new VerifyError("Unknown compiler release");

  const existing = await getContract(pool, address);
  if (existing.verified) throw new VerifyError("This contract is already verified");

  const deployed = await getDeployedCode(address);
  if (!deployed || deployed === "0x") throw new VerifyError("No contract code at that address");

  let compilation;
  try {
    compilation = prepareCompilation(input);
  } catch (e) {
    throw new VerifyError(e instanceof Error ? e.message : "Invalid standard JSON");
  }
  const settings = compilation.settings;
  const response = await fetch(
    (process.env["VERIFIER_URL"] ?? "http://verifier:8081") + "/compile",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env["API_TOKEN"] ?? ""}`,
      },
      body: JSON.stringify({ version: input.compilerVersion, input: JSON.stringify(compilation) }),
      signal: AbortSignal.timeout(70_000),
    },
  );
  const result = (await response.json()) as { output?: string; error?: string };
  if (!response.ok || !result.output)
    throw new VerifyError(
      result.error ?? "Compiler unavailable",
      response.status === 429 ? 429 : 400,
    );
  const out = JSON.parse(result.output) as {
    errors?: { severity: string; formattedMessage: string }[];
    contracts?: Record<
      string,
      Record<
        string,
        {
          abi: unknown;
          evm: {
            deployedBytecode: {
              object: string;
              immutableReferences?: Record<string, { start: number; length: number }[]>;
            };
          };
        }
      >
    >;
  };

  const fatal = (out.errors ?? []).filter((e) => e.severity === "error");
  if (fatal.length > 0) {
    throw new VerifyError("Compilation failed: " + fatal.map((e) => e.formattedMessage).join("\n"));
  }

  const matches = Object.values(out.contracts ?? {}).flatMap((contracts) =>
    contracts[input.name] ? [contracts[input.name]] : [],
  );
  if (matches.length > 1) throw new VerifyError("Contract name is ambiguous across source files");
  const compiled = matches[0];
  if (!compiled) {
    const found =
      Object.values(out.contracts ?? {})
        .flatMap((contracts) => Object.keys(contracts))
        .join(", ") || "none";
    throw new VerifyError(`Contract "${input.name}" not found in source (found: ${found})`);
  }

  if (
    !bytecodeMatches(
      compiled.evm.deployedBytecode.object,
      deployed,
      compiled.evm.deployedBytecode.immutableReferences,
    )
  ) {
    throw new VerifyError(
      "Bytecode does not match the deployed contract. Check the compiler version, optimizer setting and runs.",
    );
  }

  await pool.query(
    `INSERT INTO contracts (address, name, compiler_version, evm_version, optimization,
                            optimization_runs, license, source_code, abi,
                            constructor_arguments, compiler_settings)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (address) DO NOTHING`,
    [
      address,
      input.name,
      input.compilerVersion,
      typeof settings["evmVersion"] === "string" ? settings["evmVersion"] : null,
      !!(settings["optimizer"] as { enabled?: boolean } | undefined)?.enabled,
      (settings["optimizer"] as { runs?: number } | undefined)?.runs ?? null,
      input.license ?? null,
      input.source,
      JSON.stringify(compiled.abi),
      input.constructorArguments ?? null,
      JSON.stringify(settings),
    ],
  );

  return { address, verified: true, name: input.name };
}

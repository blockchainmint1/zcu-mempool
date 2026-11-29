import { expect, test } from "bun:test";
import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { createRequire } from "node:module";
import {
  createCompilerServer,
  COMPILE_DEADLINE_MS,
  UPLOAD_DEADLINE_MS,
  UPLOAD_IDLE_MS,
} from "./compiler-http";

test("HTTP compilation survives 11 seconds of silence, rejects concurrent jobs, and recovers", async () => {
  expect(COMPILE_DEADLINE_MS).toBe(60_000);
  expect(UPLOAD_DEADLINE_MS).toBe(15_000);
  expect(UPLOAD_IDLE_MS).toBe(10_000);
  let started: () => void = () => {};
  const workerStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  const server = createCompilerServer("test-only-token", (workerData) => {
    const worker = new Worker(
      `const { parentPort, workerData } = require('node:worker_threads'); setTimeout(() => parentPort.postMessage({output: workerData.input}), Number(workerData.input));`,
      { eval: true, workerData },
    );
    started();
    return worker;
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No HTTP listener");
  const url = `http://127.0.0.1:${address.port}/compile`;
  const post = (input: string) =>
    fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer test-only-token", "Content-Type": "application/json" },
      body: JSON.stringify({ version: "v0.8.39+commit.abc123", input }),
    });
  try {
    expect((await fetch(url)).status).toBe(401);
    const began = Date.now();
    const slow = post("11000");
    await workerStarted;
    expect((await post("1")).status).toBe(429);
    const result = await slow;
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ output: "11000" });
    expect(Date.now() - began).toBeGreaterThan(10_000);
    // Termination completes before the admission slot is released.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await post("1")).status).toBe(200);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 20_000);

test("HTTP worker deadline stops a 65-second job at 60 seconds and releases admission", async () => {
  const server = createCompilerServer(
    "test-only-token",
    (workerData) =>
      new Worker(
        `const { parentPort, workerData } = require('node:worker_threads'); setTimeout(() => parentPort.postMessage({output: 'done'}), Number(workerData.input));`,
        { eval: true, workerData },
      ),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No HTTP listener");
  const post = (input: string) =>
    fetch(`http://127.0.0.1:${address.port}/compile`, {
      method: "POST",
      headers: { Authorization: "Bearer test-only-token", "Content-Type": "application/json" },
      body: JSON.stringify({ version: "v0.8.39+commit.abc123", input }),
      signal: AbortSignal.timeout(70_000),
    });
  try {
    const started = Date.now();
    const response = await post("65000");
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Compilation exceeded 60 seconds" });
    expect(Date.now() - started).toBeGreaterThanOrEqual(60_000);
    expect(Date.now() - started).toBeLessThan(65_000);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect((await post("1")).status).toBe(200);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 75_000);

test("a real Solidity compiler returns bytecode through the HTTP service", async () => {
  const require = createRequire(import.meta.url);
  const solcPath = require.resolve("solc");
  const server = createCompilerServer(
    "test-only-token",
    (data) =>
      new Worker(
        `const {parentPort,workerData}=require('node:worker_threads'); const solc=require(workerData.solcPath); parentPort.postMessage({output:solc.compile(workerData.input)});`,
        {
          eval: true,
          workerData: { ...data, solcPath },
          resourceLimits: { maxOldGenerationSizeMb: 256 },
        },
      ),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No HTTP listener");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/compile`, {
      method: "POST",
      headers: { Authorization: "Bearer test-only-token", "Content-Type": "application/json" },
      body: JSON.stringify({
        version: "v0.8.39+commit.abc123",
        input: JSON.stringify({
          language: "Solidity",
          sources: {
            "Audit.sol": {
              content:
                "pragma solidity ^0.8.0; contract Audit { function value() external pure returns(uint) { return 42; } }",
            },
          },
          settings: { outputSelection: { "*": { "*": ["evm.deployedBytecode.object"] } } },
        }),
      }),
    });
    expect(response.status).toBe(200);
    const result = (await response.json()) as { output: string };
    const output = JSON.parse(result.output) as {
      contracts?: Record<string, Record<string, { evm: { deployedBytecode: { object: string } } }>>;
    };
    expect(
      output.contracts?.["Audit.sol"]?.["Audit"]?.evm.deployedBytecode.object.length,
    ).toBeGreaterThan(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}, 20_000);

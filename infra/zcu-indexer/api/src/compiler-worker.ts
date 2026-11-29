// This module runs only in the resource-limited verifier container, never in
// the explorer Worker or in the read API's event loop.
import { parentPort, workerData } from "node:worker_threads";
import solc from "solc";

const port = parentPort;
if (!port) throw new Error("Compiler worker requires a parent");
const data = workerData as { version: string; input: string };
const loader = solc as unknown as {
  loadRemoteVersion(
    version: string,
    cb: (err: Error | null, compiler?: { compile(input: string): string }) => void,
  ): void;
};
loader.loadRemoteVersion(data.version, (err, compiler) => {
  if (err || !compiler) return port.postMessage({ error: "Could not load compiler release" });
  try {
    const output = compiler.compile(data.input);
    if (Buffer.byteLength(output) > 2_000_000) throw new Error("Compiler output exceeds limit");
    port.postMessage({ output });
  } catch {
    port.postMessage({ error: "Compiler failed or output exceeded limit" });
  }
});

import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { Worker } from "node:worker_threads";
import { compileAdmission } from "./verification-limits.js";

export const COMPILE_DEADLINE_MS = 60_000;
export const UPLOAD_DEADLINE_MS = 15_000;
export const UPLOAD_IDLE_MS = 10_000;

type WorkerFactory = (data: { version: string; input: string }) => Worker;

/** Upload limits end before compilation; the worker deadline owns execution time. */
export function createCompilerServer(
  token: string,
  createWorker: WorkerFactory = (workerData) =>
    new Worker(new URL("./compiler-worker.js", import.meta.url), {
      workerData,
      resourceLimits: { maxOldGenerationSizeMb: 256 },
    }),
) {
  if (!token) throw new Error("API_TOKEN is required");
  const admission = compileAdmission();
  const reply = (res: http.ServerResponse, status: number, body: unknown) => {
    if (res.destroyed) return;
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  };
  const server = http.createServer(async (req, res) => {
    const given = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    const expected = Buffer.from(token);
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return reply(res, 401, { error: "Unauthorized" });
    if (req.method !== "POST" || req.url !== "/compile")
      return reply(res, 404, { error: "Not found" });
    if (!admission.acquire())
      return reply(res, 429, { error: "Verification is busy; retry shortly" });

    const cancelUpload = () => req.destroy();
    const uploadTimer = setTimeout(cancelUpload, UPLOAD_DEADLINE_MS);
    req.setTimeout(UPLOAD_IDLE_MS, cancelUpload);
    let worker: Worker | undefined;
    try {
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        const bytes = Buffer.from(chunk);
        size += bytes.length;
        if (size > 1_000_000) {
          reply(res, 413, { error: "Input too large" });
          req.destroy();
          return;
        }
        chunks.push(bytes);
      }
      clearTimeout(uploadTimer);
      req.setTimeout(0);
      req.removeListener("timeout", cancelUpload);
      const body = JSON.parse(Buffer.concat(chunks).toString()) as {
        version?: unknown;
        input?: unknown;
      };
      if (
        !body ||
        typeof body.version !== "string" ||
        !/^v\d+\.\d+\.\d+\+commit\.[0-9a-f]+$/.test(body.version) ||
        typeof body.input !== "string"
      )
        return reply(res, 400, { error: "Invalid compiler input" });
      if (res.destroyed) return;
      worker = createWorker({ version: body.version, input: body.input });
      const current = worker;
      const result = await new Promise<{ output?: string; error?: string }>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(
          () => finish(new Error("Compilation exceeded 60 seconds")),
          COMPILE_DEADLINE_MS,
        );
        const cancel = () => {
          if (!res.writableEnded) finish(new Error("Request cancelled"));
        };
        const finish = (error?: Error, value?: { output?: string; error?: string }) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          res.removeListener("close", cancel);
          if (error) reject(error);
          else resolve(value ?? { error: "Compiler returned no output" });
        };
        current.once("message", (value) => finish(undefined, value));
        current.once("error", () => finish(new Error("Compiler worker failed")));
        current.once("exit", () => finish(new Error("Compiler worker stopped before completing")));
        res.once("close", cancel);
      });
      reply(res, result.error ? 400 : 200, result);
    } catch (error) {
      reply(res, 400, {
        error:
          error instanceof SyntaxError
            ? "Invalid JSON"
            : error instanceof Error
              ? error.message
              : "Compilation failed",
      });
    } finally {
      clearTimeout(uploadTimer);
      req.removeListener("timeout", cancelUpload);
      if (!req.destroyed) req.setTimeout(0);
      try {
        if (worker) await worker.terminate();
      } finally {
        admission.release();
      }
    }
  });
  server.requestTimeout = UPLOAD_DEADLINE_MS;
  server.headersTimeout = UPLOAD_IDLE_MS;
  return server;
}

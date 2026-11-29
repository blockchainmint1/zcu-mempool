import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { Worker } from "node:worker_threads";
import { compileAdmission } from "./verification-limits.js";

const token = process.env["API_TOKEN"];
if (!token) throw new Error("API_TOKEN is required");
const admission = compileAdmission();
const reply = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
};
const server = http
  .createServer(async (req, res) => {
    const given = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, ""));
    const expected = Buffer.from(token);
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      return reply(res, 401, { error: "Unauthorized" });
    if (req.method !== "POST" || req.url !== "/compile")
      return reply(res, 404, { error: "Not found" });
    if (!admission.acquire())
      return reply(res, 429, { error: "Verification is busy; retry shortly" });
    req.setTimeout(10_000, () => req.destroy());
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
      const body = JSON.parse(Buffer.concat(chunks).toString()) as {
        version?: unknown;
        input?: unknown;
      };
      if (
        !body ||
        typeof body.version !== "string" ||
        !/^v\d+\.\d+\.\d+\+commit\.[0-9a-f]+$/.test(body.version) ||
        typeof body.input !== "string"
      ) {
        return reply(res, 400, { error: "Invalid compiler input" });
      }
      worker = new Worker(new URL("./compiler-worker.js", import.meta.url), {
        workerData: { version: body.version, input: body.input },
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      });
      const current = worker;
      const result = await new Promise<{ output?: string; error?: string }>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Compilation exceeded 60 seconds")),
          60_000,
        );
        current.once("message", (value) => {
          clearTimeout(timer);
          resolve(value);
        });
        current.once("error", () => {
          clearTimeout(timer);
          reject(new Error("Compiler worker failed"));
        });
        current.once("exit", () => {
          clearTimeout(timer);
          reject(new Error("Compiler worker stopped before completing"));
        });
        res.once("close", () => {
          if (!res.writableEnded) {
            clearTimeout(timer);
            reject(new Error("Request cancelled"));
          }
        });
      });
      reply(res, result.error ? 400 : 200, result);
    } catch (error) {
      if (!res.destroyed)
        reply(res, 400, {
          error:
            error instanceof SyntaxError
              ? "Invalid JSON"
              : error instanceof Error
                ? error.message
                : "Compilation failed",
        });
    } finally {
      if (worker) await worker.terminate();
      admission.release();
    }
  })
  .listen(8081);
server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

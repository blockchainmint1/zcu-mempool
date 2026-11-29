import { createFileRoute } from "@tanstack/react-router";
import { optionsHandler, jsonResponse, errorResponse } from "@/lib/api/cors";
import { getCompilerVersions, submitVerification, indexerConfigured } from "@/lib/zcu/indexer";
import { boundedJson } from "@/lib/api/body";
import { intParam } from "@/lib/api/params";

export const Route = createFileRoute("/api/v1/verify")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,

      // Compiler list, so the form can offer real solc releases.
      GET: async () => {
        if (!indexerConfigured()) return errorResponse("Verification requires the indexer", 503);
        const data = await getCompilerVersions();
        if (!data) return errorResponse("Compiler list unavailable", 503);
        return jsonResponse(data, { headers: { "Cache-Control": "public, max-age=3600" } });
      },

      POST: async ({ request }) => {
        if (!indexerConfigured()) return errorResponse("Verification requires the indexer", 503);

        let body: Record<string, unknown>;
        try {
          body = await boundedJson(request);
        } catch (e) {
          if (e instanceof RangeError) return errorResponse("Body too large", 413);
          return errorResponse("Invalid JSON body", 400);
        }

        const address = String(body["address"] ?? "").trim();
        const name = String(body["name"] ?? "").trim();
        const compilerVersion = String(body["compilerVersion"] ?? "").trim();
        const source = String(body["source"] ?? "");

        if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return errorResponse("Invalid address", 400);
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name))
          return errorResponse("Invalid contract name", 400);
        if (!/^v\d+\.\d+\.\d+\+commit\.[0-9a-f]+$/.test(compilerVersion))
          return errorResponse("Invalid compiler version", 400);
        if (source.trim().length < 20) return errorResponse("Source code is required", 400);
        if (new TextEncoder().encode(source).byteLength > 500_000)
          return errorResponse("Source exceeds 500 KB", 413);

        const result = await submitVerification({
          address,
          name,
          compilerVersion,
          source,
          optimization: !!body["optimization"],
          optimizationRuns: intParam(String(body["optimizationRuns"] ?? 200), 200, 0, 1_000_000),
          evmVersion: body["evmVersion"] ? String(body["evmVersion"]) : null,
          license: body["license"] ? String(body["license"]) : null,
          constructorArguments: body["constructorArguments"]
            ? String(body["constructorArguments"])
            : null,
        });

        if (!result.ok) {
          return errorResponse(result.message ?? "Verification failed", result.status);
        }
        return jsonResponse({ verified: true, address, name });
      },
    },
  },
});

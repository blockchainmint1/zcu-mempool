import { intParam } from "@/lib/api/params";
import { createFileRoute } from "@tanstack/react-router";
import { optionsHandler, jsonResponse, errorResponse } from "@/lib/api/cors";
import { getTokens, indexerConfigured } from "@/lib/zcu/indexer";

export const Route = createFileRoute("/api/v1/tokens/")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,
      GET: async ({ request }) => {
        if (!indexerConfigured()) return errorResponse("Tokens require the indexer", 503);

        const url = new URL(request.url);
        const page = intParam(url.searchParams.get("page"), 1, 1, 100_000);
        const pageSize = intParam(url.searchParams.get("pageSize"), 50, 1, 100);

        const data = await getTokens(page, pageSize);
        if (!data) return errorResponse("Indexer unavailable", 503);
        return jsonResponse(data);
      },
    },
  },
});

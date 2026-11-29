import { createFileRoute } from "@tanstack/react-router";
import { optionsHandler, jsonResponse, errorResponse } from "@/lib/api/cors";
import { getHashrate } from "@/lib/zcu/chain";
import { intParam } from "@/lib/api/params";

export const Route = createFileRoute("/api/v1/mining/hashrate")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const sample = intParam(url.searchParams.get("sample"), 120, 10, 500);
          return jsonResponse(await getHashrate(sample), {
            headers: { "Cache-Control": "public, max-age=30, s-maxage=30" },
          });
        } catch (e) {
          return errorResponse((e as Error).message, 502);
        }
      },
    },
  },
});

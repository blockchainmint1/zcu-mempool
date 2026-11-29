import { createFileRoute } from "@tanstack/react-router";
import { optionsHandler, jsonResponse, errorResponse } from "@/lib/api/cors";
import { getMiners } from "@/lib/zcu/chain";
import { intParam } from "@/lib/api/params";

export const Route = createFileRoute("/api/v1/mining/miners")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const window = intParam(url.searchParams.get("window"), 200, 10, 500);
          return jsonResponse(await getMiners(window), {
            headers: { "Cache-Control": "public, max-age=60, s-maxage=60" },
          });
        } catch (e) {
          return errorResponse((e as Error).message, 502);
        }
      },
    },
  },
});

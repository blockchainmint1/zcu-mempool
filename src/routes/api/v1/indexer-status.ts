import { createFileRoute } from "@tanstack/react-router";
import { optionsHandler, jsonResponse, errorResponse } from "@/lib/api/cors";
import { getIndexerCheckpoint } from "@/lib/zcu/indexer";
import { getTipHeight } from "@/lib/zcu/chain";
import { historyStatus } from "@/lib/zcu/analytics-state";

export const Route = createFileRoute("/api/v1/indexer-status")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,
      GET: async () => {
        try {
          const [tip, checkpoint] = await Promise.allSettled([
            getTipHeight(),
            getIndexerCheckpoint(),
          ]);
          const data = historyStatus(
            tip.status === "fulfilled" ? tip.value : null,
            checkpoint.status === "fulfilled" ? checkpoint.value : null,
          );
          return jsonResponse(data, {
            headers: {
              "Cache-Control":
                data.available && data.tipHeight !== null
                  ? "public, max-age=30, s-maxage=30"
                  : "no-store",
            },
          });
        } catch {
          return errorResponse("History status is temporarily unavailable", 502);
        }
      },
    },
  },
});

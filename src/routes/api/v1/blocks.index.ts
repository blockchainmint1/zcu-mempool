import { createFileRoute } from "@tanstack/react-router";
import { optionsHandler, jsonResponse, errorResponse } from "@/lib/api/cors";
import { getRecentBlocks, getTipHeight } from "@/lib/zcu/chain";
import { intParam, blockPage } from "@/lib/api/params";

export const Route = createFileRoute("/api/v1/blocks/")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,
      GET: async ({ request }) => {
        try {
          const url = new URL(request.url);
          const count = intParam(url.searchParams.get("count"), 15, 1, 100);
          const beforeRaw = url.searchParams.get("before");
          const before =
            beforeRaw == null ? undefined : intParam(beforeRaw, -1, 0, Number.MAX_SAFE_INTEGER);
          if (before === -1) return errorResponse("Invalid before height", 400);
          const page = blockPage(before, await getTipHeight());

          const blocks = await getRecentBlocks(count, page.start);
          // Historic pages are immutable; the live tip is not.
          const cache = page.cacheSeconds;
          return jsonResponse(blocks, {
            headers: { "Cache-Control": `public, max-age=${cache}, s-maxage=${cache}` },
          });
        } catch (e) {
          return errorResponse((e as Error).message, 502);
        }
      },
    },
  },
});

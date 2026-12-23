import { createFileRoute } from "@tanstack/react-router";
import { errorResponse, jsonResponse, optionsHandler } from "@/lib/api/cors";
import { rpc, rpcBatch, toHexQuantity } from "@/lib/zcu/rpc.server";
import { balancePoint, balanceSampleHeights } from "@/lib/zcu/balance-history";
import type { BalanceHistory, BalancePoint } from "@/lib/zcu/balance-history";
import { getAddressBalanceHistory } from "@/lib/zcu/indexer";

type Header = { number: string; timestamp: string; hash: string };

export const Route = createFileRoute("/api/v1/address/$addr/balance-history")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,
      GET: async ({ params, request }) => {
        if (!/^0x[0-9a-fA-F]{40}$/.test(params.addr)) return errorResponse("Invalid address", 400);
        const search = new URL(request.url).searchParams;
        const requested = search.get("window") ?? "recent-blocks";
        if (
          requested !== "recent-blocks" &&
          requested !== "7d" &&
          requested !== "30d" &&
          requested !== "all"
        )
          return errorResponse("window must be recent-blocks, 7d, 30d or all", 400);
        const value = search.get("blocks") ?? "128";
        if (value !== "32" && value !== "128")
          return errorResponse("blocks must be 32 or 128", 400);
        const blocks = value === "32" ? 32 : 128;
        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12_000)]);
        try {
          if (requested !== "recent-blocks") {
            const indexed = await getAddressBalanceHistory(params.addr, requested, signal);
            if (
              indexed?.source === "indexer" &&
              indexed.window === requested &&
              indexed.coverage &&
              indexed.history.length > 1
            ) {
              return jsonResponse(indexed, { headers: { "Cache-Control": "no-store" } });
            }
          }
          const tip = await rpc<Header | null>("eth_getBlockByNumber", ["latest", false], signal);
          if (!tip) return errorResponse("Balance history is temporarily unavailable", 503);
          const heights = balanceSampleHeights(Number(BigInt(tip.number)), blocks);
          const headers = await rpcBatch<Header>(
            heights.slice(0, -1).map((height) => ({
              method: "eth_getBlockByNumber",
              params: [toHexQuantity(height), false],
            })),
            signal,
          );
          headers.push(tip);
          // EIP-1898 pins each balance to its canonical block hash, not a moving height.
          const available = headers.filter((header): header is Header => header !== null);
          const balances = await rpcBatch<string>(
            available.map((header) => ({
              method: "eth_getBalance",
              params: [params.addr, { blockHash: header.hash, requireCanonical: true }],
            })),
            signal,
          );
          const history = available
            .map((header, i) => balancePoint(header, balances[i] ?? null))
            .filter((point): point is BalancePoint => point !== null);
          if (history.length < 2)
            return errorResponse("Historical account state is unavailable", 503);
          const result: BalanceHistory = {
            address: params.addr.toLowerCase(),
            source: "live-node",
            window: "recent-blocks",
            requestedWindow: requested,
            requestedBlocks: blocks,
            sampledBlocks: history.length,
            missingSamples: heights.length - history.length,
            history,
          };
          return jsonResponse(result, {
            headers: {
              "Cache-Control": result.missingSamples
                ? "no-store"
                : "public, max-age=60, s-maxage=60",
            },
          });
        } catch {
          if (request.signal.aborted) return errorResponse("Request cancelled", 499);
          return errorResponse("Balance history is temporarily unavailable", 503);
        }
      },
    },
  },
});

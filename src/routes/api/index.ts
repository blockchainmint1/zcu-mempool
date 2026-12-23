import { createFileRoute } from "@tanstack/react-router";
import { boundedText } from "@/lib/api/body";
import { CORS_HEADERS, optionsHandler } from "@/lib/api/cors";
import { handleCompat, type CompatDeps } from "@/lib/scan-compat/etherscan";
import { rpc, rpcBatch } from "@/lib/zcu/rpc.server";
import { getTx } from "@/lib/zcu/chain";
import {
  getAddressTokenBalances,
  getAddressTokenTransfers,
  getAddressTxs,
  getContract,
  getRichlist,
  getToken,
  getTokenHolders,
} from "@/lib/zcu/indexer";

const deps: CompatDeps = {
  rpc: (method, params) => rpc(method, params),
  rpcBatch: (calls) => rpcBatch(calls),
  getTx,
  getAddressTxs,
  getAddressTokenTransfers,
  getAddressTokenBalances,
  getRichlist,
  getContract,
  getToken,
  getTokenHolders,
};

const MAX_FORM_BYTES = 8_192;

async function respond(params: URLSearchParams): Promise<Response> {
  const result = await handleCompat(params, deps);
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": result.cacheable ? "public, max-age=5, s-maxage=5" : "no-store",
      ...CORS_HEADERS,
    },
  });
}

// Etherscan-style read API kept for callers of the retired scan.zerochill.com.
export const Route = createFileRoute("/api/")({
  server: {
    handlers: {
      OPTIONS: optionsHandler,
      GET: async ({ request }) => respond(new URL(request.url).searchParams),
      // Some Etherscan clients send the same read parameters as a form post.
      POST: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        let text: string;
        try {
          text = await boundedText(request, MAX_FORM_BYTES);
        } catch (e) {
          if (!(e instanceof RangeError)) throw e;
          return new Response(
            JSON.stringify({ message: "Body too large", result: null, status: "0" }),
            {
              status: 413,
              headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "no-store",
                ...CORS_HEADERS,
              },
            },
          );
        }
        const type = request.headers.get("content-type") ?? "";
        if (type.includes("application/x-www-form-urlencoded")) {
          for (const [key, value] of new URLSearchParams(text)) {
            if (!params.has(key)) params.set(key, value);
          }
        }
        return respond(params);
      },
    },
  },
});

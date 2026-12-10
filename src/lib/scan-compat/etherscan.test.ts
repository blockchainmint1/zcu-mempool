import { expect, test } from "bun:test";
import {
  handleCompat,
  MAX_LOG_BLOCK_SPAN,
  PRUNED_STATE_MESSAGE,
  type CompatDeps,
} from "./etherscan";
import { legacyScanTarget } from "./paths";

const A = "0x648BfC5d58504094EB6733C97E299FD08920a80f";
const H = "0x" + "ab".repeat(32);

function deps(over: Partial<CompatDeps> = {}): CompatDeps {
  const never = async () => {
    throw new Error("unexpected upstream call");
  };
  return {
    rpc: never,
    rpcBatch: never,
    getTx: never,
    getAddressTxs: never,
    getAddressTokenTransfers: never,
    getAddressTokenBalances: never,
    getRichlist: never,
    getContract: never,
    getToken: never,
    getTokenHolders: never,
    ...over,
  };
}
const q = (s: string) => new URLSearchParams(s);

test("balance returns exact decimal wei", async () => {
  const r = await handleCompat(
    q(`module=account&action=balance&address=${A}`),
    deps({ rpc: async () => "0x316f2a1b2c3d4e5f60718" }),
  );
  expect(r.status).toBe(200);
  expect(r.body).toEqual({
    message: "OK",
    result: BigInt("0x316f2a1b2c3d4e5f60718").toString(),
    status: "1",
  });
});

test("eth_block_number keeps the JSON-RPC envelope", async () => {
  const r = await handleCompat(
    q("module=block&action=eth_block_number"),
    deps({ rpc: async () => "0x11e21" }),
  );
  expect(r.body).toEqual({ jsonrpc: "2.0", result: "0x11e21", id: 1 });
});

test("missing module/action and unknown actions are refused, uncached", async () => {
  const missing = await handleCompat(q("module=account"), deps());
  expect(missing.status).toBe(400);
  const unknown = await handleCompat(q("module=stats&action=ethsupply"), deps());
  expect(unknown.status).toBe(400);
  expect(unknown.cacheable).toBe(false);
});

test("a node outage is an uncached failure, never an empty healthy answer", async () => {
  const r = await handleCompat(
    q(`module=account&action=balance&address=${A}`),
    deps({
      rpc: async () => {
        throw new Error("502");
      },
    }),
  );
  expect(r.status).toBe(502);
  expect(r.cacheable).toBe(false);
  expect((r.body as { status: string }).status).toBe("0");
});

test("an unavailable indexer is reported, not shown as zero transactions", async () => {
  const r = await handleCompat(
    q(`module=account&action=txlist&address=${A}`),
    deps({ rpc: async () => "0x10", getAddressTxs: async () => null }),
  );
  expect(r.status).toBe(503);
  expect(r.cacheable).toBe(false);
});

test("txlist refuses filters it cannot honour and caps the page size", async () => {
  const refused = await handleCompat(
    q(`module=account&action=txlist&address=${A}&sort=asc`),
    deps(),
  );
  expect((refused.body as { status: string }).status).toBe("0");

  let seen = 0;
  const r = await handleCompat(
    q(`module=account&action=txlist&address=${A}&startblock=0&sort=desc&offset=10000`),
    deps({
      rpc: async () => "0x64",
      getAddressTxs: async (_a, page, size) => {
        seen = size;
        return {
          address: A.toLowerCase(),
          page,
          pageSize: size,
          total: 1,
          totalPages: 1,
          transactions: [
            {
              hash: H,
              blockNumber: 90,
              transactionIndex: 0,
              from: A.toLowerCase(),
              to: null,
              value: "5",
              gas: 21000,
              gasUsed: 21000,
              gasPrice: "7",
              fee: "147000",
              status: 0,
              nonce: 3,
              methodId: null,
              contractAddress: null,
              timestamp: 1700000000,
              direction: "out",
            },
          ],
        };
      },
    }),
  );
  expect(seen).toBe(100);
  const row = (r.body as { result: Array<Record<string, string>> }).result[0]!;
  expect(row["confirmations"]).toBe("11");
  expect(row["isError"]).toBe("1");
  expect(row["value"]).toBe("5");
});

test("balancemulti is bounded to 20 addresses", async () => {
  const many = Array.from({ length: 21 }, () => A).join(",");
  const r = await handleCompat(q(`module=account&action=balancemulti&address=${many}`), deps());
  expect((r.body as { status: string }).status).toBe("0");
});

test("log queries need a bounded range and a filter", async () => {
  const wide = await handleCompat(
    q(`module=logs&action=getLogs&fromBlock=0&toBlock=${MAX_LOG_BLOCK_SPAN + 1}&address=${A}`),
    deps(),
  );
  expect((wide.body as { status: string }).status).toBe("0");
  const unfiltered = await handleCompat(
    q("module=logs&action=getLogs&fromBlock=1&toBlock=2"),
    deps(),
  );
  expect((unfiltered.body as { status: string }).status).toBe("0");

  let filter: unknown;
  await handleCompat(
    q(`module=logs&action=getLogs&fromBlock=10&toBlock=20&address=${A}&topic1=${H}`),
    deps({
      rpc: async (_m, p) => {
        filter = p[0];
        return [];
      },
    }),
  );
  expect(filter).toEqual({
    fromBlock: "0xa",
    toBlock: "0x14",
    address: A.toLowerCase(),
    topics: [null, H],
  });
});

test("unverified contracts never return an ABI", async () => {
  const r = await handleCompat(
    q(`module=contract&action=getabi&address=${A}`),
    deps({ getContract: async () => ({ address: A.toLowerCase(), verified: false }) }),
  );
  expect(r.body).toEqual({
    message: "Contract source code not verified",
    result: null,
    status: "0",
  });
});

test("old explorer page addresses map to the matching pages", () => {
  expect(legacyScanTarget("/accounts")).toEqual({ to: "/richlist" });
  expect(legacyScanTarget("/pending-transactions")).toEqual({ to: "/mempool" });
  expect(legacyScanTarget(`/address/${A}/token-transfers`)).toEqual({
    to: "/address/$addr",
    addr: A,
  });
  expect(legacyScanTarget(`/tx/${H}/internal-transactions`)).toEqual({ to: "/tx/$txid", txid: H });
  expect(legacyScanTarget("/blocks/123")).toEqual({ to: "/block/$hash", hash: "123" });
  expect(legacyScanTarget(`/tokens/${A}/token-holders`)).toEqual({ to: "/token/$addr", addr: A });
  expect(legacyScanTarget("/address/not-an-address/x")).toBeNull();
  expect(legacyScanTarget("/nothing-here")).toBeNull();
});

test("empty lists answer like the retired explorer: status 0 with an empty array", async () => {
  const empty = { status: "0", result: [] };
  const txs = await handleCompat(
    q(`module=account&action=txlist&address=${A}`),
    deps({
      rpc: async () => "0x10",
      getAddressTxs: async () => ({ transactions: [] }) as never,
    }),
  );
  expect(txs.status).toBe(200);
  expect(txs.body).toEqual({ ...empty, message: "No transactions found" });
  const logs = await handleCompat(
    q(`module=logs&action=getLogs&fromBlock=10&toBlock=20&address=${A}`),
    deps({ rpc: async () => [] }),
  );
  expect(logs.status).toBe(200);
  expect(logs.body).toEqual({ ...empty, message: "No logs found" });
});

test("pruned historical state is an honest uncached refusal, not an outage", async () => {
  const pruned = await handleCompat(
    q(`module=account&action=eth_get_balance&address=${A}&block=16`),
    deps({
      rpc: async () => {
        throw new Error("missing trie node abc (path ) <nil>");
      },
    }),
  );
  expect(pruned.status).toBe(200);
  expect(pruned.cacheable).toBe(false);
  expect(pruned.body).toEqual({ message: PRUNED_STATE_MESSAGE, result: null, status: "0" });

  const outage = await handleCompat(
    q(`module=account&action=eth_get_balance&address=${A}&block=16`),
    deps({
      rpc: async () => {
        throw new Error("HTTP 502 from ZCU RPC");
      },
    }),
  );
  expect(outage.status).toBe(502);
  expect(outage.cacheable).toBe(false);
});

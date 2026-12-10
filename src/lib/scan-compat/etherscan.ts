// Etherscan/Blockscout-style `/api?module=…&action=…` compatibility layer.
//
// Exists so callers of the retired scan.zerochill.com explorer keep working.
// Pure: every upstream is injected, so behaviour is testable without a node.
// Only actions this explorer can answer truthfully are implemented; anything
// else is refused rather than answered with invented or empty data.

import type { ZcuTx } from "@/lib/zcu/types";
import type {
  IndexerContract,
  IndexerRichlist,
  IndexerTokenHolders,
  IndexerTokenPage,
  IndexerTokenPosition,
  IndexerTokenSummary,
  IndexerTxPage,
} from "@/lib/zcu/indexer";

export interface CompatDeps {
  rpc: (method: string, params: unknown[]) => Promise<unknown>;
  rpcBatch: (
    calls: Array<{ method: string; params?: unknown[] }>,
  ) => Promise<Array<unknown | null>>;
  getTx: (hash: string) => Promise<ZcuTx | null>;
  getAddressTxs: (address: string, page: number, pageSize: number) => Promise<IndexerTxPage | null>;
  getAddressTokenTransfers: (
    address: string,
    page: number,
    pageSize: number,
  ) => Promise<IndexerTokenPage | null>;
  getAddressTokenBalances: (
    address: string,
  ) => Promise<{ address: string; positions: IndexerTokenPosition[] } | null>;
  getRichlist: (limit: number, offset: number) => Promise<IndexerRichlist | null>;
  getContract: (address: string) => Promise<IndexerContract | null>;
  getToken: (address: string) => Promise<IndexerTokenSummary | null>;
  getTokenHolders: (
    address: string,
    limit: number,
    offset: number,
  ) => Promise<IndexerTokenHolders | null>;
}

export interface CompatResult {
  /** HTTP status. */
  status: number;
  body: unknown;
  /** False for anything that is not a healthy answer; such responses are never cached. */
  cacheable: boolean;
}

export const MAX_PAGE = 100;
export const MAX_BALANCE_ADDRESSES = 20;
export const MAX_LOG_BLOCK_SPAN = 2_000;
export const MAX_LOGS = 1_000;

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;

/** Every action this layer answers, for docs and tests. */
export const SUPPORTED_ACTIONS: Record<string, readonly string[]> = {
  account: [
    "balance",
    "balancemulti",
    "eth_get_balance",
    "txlist",
    "tokentx",
    "tokenlist",
    "tokenbalance",
    "listaccounts",
  ],
  block: ["eth_block_number"],
  transaction: ["gettxinfo", "gettxreceiptstatus", "getstatus"],
  contract: ["getabi", "getsourcecode"],
  token: ["getToken", "getTokenHolders"],
  logs: ["getLogs"],
};

class CompatError extends Error {
  constructor(
    message: string,
    public status = 200,
  ) {
    super(message);
  }
}

const ok = (result: unknown, message = "OK"): CompatResult => ({
  status: 200,
  body: { message, result, status: "1" },
  cacheable: true,
});

/** Blockscout and Etherscan answer an empty list with status "0" and an empty array. */
const none = (message: string): CompatResult => ({
  status: 200,
  body: { message, result: [], status: "0" },
  cacheable: true,
});

export const PRUNED_STATE_MESSAGE =
  "Historical state for this block is not kept by the public node; only recent blocks can be queried";

/** geth's exact answer for state it has pruned; any other node error stays an outage. */
function isPrunedState(error: unknown): boolean {
  return error instanceof Error && /missing trie node/i.test(error.message);
}

const fail = (message: string, status = 200, result: unknown = null): CompatResult => ({
  status,
  body: { message, result, status: "0" },
  cacheable: false,
});

function address(params: URLSearchParams, key: string): string {
  const value = (params.get(key) ?? "").trim();
  if (!ADDRESS_RE.test(value)) throw new CompatError(`Invalid ${key} hash`);
  return value.toLowerCase();
}

function txHash(params: URLSearchParams): string {
  const value = (params.get("txhash") ?? "").trim();
  if (!HASH_RE.test(value)) throw new CompatError("Invalid txhash format");
  return value.toLowerCase();
}

function boundedInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (raw == null || raw.trim() === "") return fallback;
  if (!/^\d{1,9}$/.test(raw.trim())) throw new CompatError("Invalid pagination parameter");
  return Math.min(max, Math.max(min, Number(raw.trim())));
}

function paging(params: URLSearchParams): { page: number; size: number } {
  return {
    page: boundedInt(params.get("page"), 1, 1, 100_000),
    // Etherscan calls the page size "offset".
    size: boundedInt(params.get("offset"), MAX_PAGE, 1, MAX_PAGE),
  };
}

/** Refuse filters we cannot honour rather than silently returning unfiltered rows. */
function refuseUnsupported(params: URLSearchParams, keys: string[]): void {
  for (const key of keys) {
    const value = params.get(key);
    if (value == null || value === "") continue;
    if (key === "sort" && value.toLowerCase() === "desc") continue;
    if (key === "startblock" && /^0+$/.test(value)) continue;
    throw new CompatError(
      `The '${key}' parameter is not supported; results are newest first, ${MAX_PAGE} per page`,
    );
  }
}

function unavailable(what: string): never {
  throw new CompatError(`${what} is temporarily unavailable`, 503);
}

function hexToBigInt(value: unknown): bigint {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) {
    throw new CompatError("Unexpected node response", 502);
  }
  return BigInt(value);
}

async function tipHeight(deps: CompatDeps): Promise<number> {
  return Number(hexToBigInt(await deps.rpc("eth_blockNumber", [])));
}

function blockTag(raw: string | null): string {
  if (raw == null || raw === "" || raw === "latest") return "latest";
  if (raw === "earliest" || raw === "pending") return raw;
  if (/^\d{1,12}$/.test(raw)) return "0x" + Number(raw).toString(16);
  throw new CompatError("Invalid block");
}

function tokenType(type: string): string {
  return type === "erc20" ? "ERC-20" : type === "erc721" ? "ERC-721" : "unknown";
}

type Handler = (params: URLSearchParams, deps: CompatDeps) => Promise<CompatResult>;

const HANDLERS: Record<string, Handler> = {
  "block.eth_block_number": async (params, deps) => {
    const result = await deps.rpc("eth_blockNumber", []);
    hexToBigInt(result);
    const id = boundedInt(params.get("id"), 1, 0, 999_999_999);
    return { status: 200, body: { jsonrpc: "2.0", result, id }, cacheable: true };
  },

  "account.eth_get_balance": async (params, deps) => {
    const tag = blockTag(params.get("block"));
    let result: unknown;
    try {
      result = await deps.rpc("eth_getBalance", [address(params, "address"), tag]);
    } catch (e) {
      // Permanent for this node, not an outage; still never cached, as with every refusal.
      if (isPrunedState(e)) throw new CompatError(PRUNED_STATE_MESSAGE);
      throw e;
    }
    hexToBigInt(result);
    const id = boundedInt(params.get("id"), 1, 0, 999_999_999);
    return { status: 200, body: { jsonrpc: "2.0", result, id }, cacheable: true };
  },

  "account.balance": async (params, deps) => {
    const result = await deps.rpc("eth_getBalance", [address(params, "address"), "latest"]);
    return ok(hexToBigInt(result).toString());
  },

  "account.balancemulti": async (params, deps) => {
    const list = (params.get("address") ?? "").split(",").map((a) => a.trim());
    if (list.length === 0 || list.length > MAX_BALANCE_ADDRESSES) {
      throw new CompatError(`Provide 1 to ${MAX_BALANCE_ADDRESSES} addresses`);
    }
    if (!list.every((a) => ADDRESS_RE.test(a))) throw new CompatError("Invalid address hash");
    const balances = await deps.rpcBatch(
      list.map((a) => ({ method: "eth_getBalance", params: [a.toLowerCase(), "latest"] })),
    );
    return ok(
      list.map((account, i) => ({
        account: account.toLowerCase(),
        balance: hexToBigInt(balances[i]).toString(),
      })),
    );
  },

  "account.txlist": async (params, deps) => {
    const addr = address(params, "address");
    refuseUnsupported(params, ["sort", "startblock", "endblock", "filterby"]);
    const { page, size } = paging(params);
    const [history, tip] = await Promise.all([
      deps.getAddressTxs(addr, page, size),
      tipHeight(deps),
    ]);
    if (!history) unavailable("Transaction history");
    if (history.transactions.length === 0) return none("No transactions found");
    return ok(
      history.transactions.map((t) => ({
        blockNumber: String(t.blockNumber),
        confirmations: String(Math.max(0, tip - t.blockNumber + 1)),
        timeStamp: String(t.timestamp),
        hash: t.hash,
        nonce: String(t.nonce),
        transactionIndex: String(t.transactionIndex),
        from: t.from,
        to: t.to ?? "",
        value: t.value,
        gas: String(t.gas),
        gasPrice: t.gasPrice,
        gasUsed: t.gasUsed == null ? "" : String(t.gasUsed),
        isError: t.status === 0 ? "1" : "0",
        txreceipt_status: t.status == null ? "" : String(t.status),
        contractAddress: t.contractAddress ?? "",
        methodId: t.methodId ?? "",
      })),
    );
  },

  "account.tokentx": async (params, deps) => {
    const addr = address(params, "address");
    refuseUnsupported(params, ["sort", "startblock", "endblock", "contractaddress"]);
    const { page, size } = paging(params);
    const [transfers, tip] = await Promise.all([
      deps.getAddressTokenTransfers(addr, page, size),
      tipHeight(deps),
    ]);
    if (!transfers) unavailable("Token transfer history");
    if (transfers.transfers.length === 0) return none("No token transfers found");
    return ok(
      transfers.transfers.map((t) => ({
        blockNumber: String(t.blockNumber),
        confirmations: String(Math.max(0, tip - t.blockNumber + 1)),
        timeStamp: String(t.timestamp),
        hash: t.txHash,
        logIndex: String(t.logIndex),
        contractAddress: t.token,
        from: t.from ?? "",
        to: t.to ?? "",
        value: t.value ?? "",
        ...(t.tokenId == null ? {} : { tokenID: t.tokenId }),
        tokenSymbol: t.symbol ?? "",
        tokenDecimal: t.decimals == null ? "" : String(t.decimals),
      })),
    );
  },

  "account.tokenlist": async (params, deps) => {
    const balances = await deps.getAddressTokenBalances(address(params, "address"));
    if (!balances) unavailable("Token balances");
    if (balances.positions.length === 0) return none("No tokens found");
    return ok(
      balances.positions.map((p) => ({
        balance: p.balance,
        contractAddress: p.address,
        decimals: p.decimals == null ? "" : String(p.decimals),
        name: p.name ?? "",
        symbol: p.symbol ?? "",
        type: tokenType(p.type),
      })),
    );
  },

  "account.tokenbalance": async (params, deps) => {
    const token = address(params, "contractaddress");
    const holder = address(params, "address");
    // balanceOf(address)
    const data = "0x70a08231" + holder.slice(2).padStart(64, "0");
    const result = await deps.rpc("eth_call", [{ to: token, data }, "latest"]);
    if (typeof result !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(result)) {
      throw new CompatError("Contract did not return a token balance");
    }
    return ok(BigInt(result).toString());
  },

  "account.listaccounts": async (params, deps) => {
    const { page, size } = paging(params);
    const list = await deps.getRichlist(size, (page - 1) * size);
    if (!list) unavailable("Account list");
    return ok(list.holders.map((h) => ({ address: h.address, balance: h.balance })));
  },

  "transaction.gettxinfo": async (params, deps) => {
    const hash = txHash(params);
    const [tx, tip] = await Promise.all([deps.getTx(hash), tipHeight(deps)]);
    if (!tx) return fail("Transaction not found");
    return ok({
      hash: tx.hash,
      blockNumber: tx.blockNumber == null ? "" : String(tx.blockNumber),
      confirmations: tx.blockNumber == null ? "0" : String(Math.max(0, tip - tx.blockNumber + 1)),
      timeStamp: tx.timestamp == null ? "" : String(tx.timestamp),
      from: tx.from,
      to: tx.to ?? "",
      value: tx.value,
      input: tx.input,
      gasLimit: String(tx.gas),
      gasPrice: tx.gasPrice,
      gasUsed: tx.gasUsed == null ? "" : String(tx.gasUsed),
      success: tx.status === 1,
      logs: tx.logs.map((l) => ({
        address: l.address,
        data: l.data,
        topics: l.topics,
        index: String(l.logIndex),
      })),
    });
  },

  "transaction.gettxreceiptstatus": async (params, deps) => {
    const tx = await deps.getTx(txHash(params));
    if (!tx || tx.status == null) return ok({ status: "" });
    return ok({ status: String(tx.status) });
  },

  "transaction.getstatus": async (params, deps) => {
    const tx = await deps.getTx(txHash(params));
    if (!tx) return fail("Transaction not found");
    return ok({ isError: tx.status === 0 ? "1" : "0", errDescription: "" });
  },

  "contract.getabi": async (params, deps) => {
    const contract = await deps.getContract(address(params, "address"));
    if (!contract) unavailable("Contract lookup");
    if (!contract.verified) return fail("Contract source code not verified");
    return ok(JSON.stringify(contract.abi));
  },

  "contract.getsourcecode": async (params, deps) => {
    const addr = address(params, "address");
    const contract = await deps.getContract(addr);
    if (!contract) unavailable("Contract lookup");
    if (!contract.verified) return ok([{ Address: addr }]);
    return ok([
      {
        Address: contract.address,
        SourceCode: contract.sourceCode,
        ABI: JSON.stringify(contract.abi),
        ContractName: contract.name,
        CompilerVersion: contract.compilerVersion,
        OptimizationUsed: contract.optimization ? "true" : "false",
        OptimizationRuns: contract.optimizationRuns ?? "",
        EVMVersion: contract.evmVersion ?? "default",
        ConstructorArguments: contract.constructorArguments ?? "",
        LicenseType: contract.license ?? "",
        FileName: "",
        IsProxy: "false",
      },
    ]);
  },

  "token.getToken": async (params, deps) => {
    const addr = address(params, "contractaddress");
    const token = await deps.getToken(addr);
    if (!token) return fail("Token not found or temporarily unavailable", 200);
    return ok({
      cataloged: true,
      contractAddress: token.address,
      decimals: token.decimals == null ? "" : String(token.decimals),
      name: token.name ?? "",
      symbol: token.symbol ?? "",
      totalSupply: token.totalSupply ?? "",
      type: tokenType(token.type),
    });
  },

  "token.getTokenHolders": async (params, deps) => {
    const addr = address(params, "contractaddress");
    const { page, size } = paging(params);
    const holders = await deps.getTokenHolders(addr, size, (page - 1) * size);
    if (!holders) return fail("Token not found or temporarily unavailable", 200);
    return ok(holders.holders.map((h) => ({ address: h.address, value: h.balance })));
  },

  "logs.getLogs": async (params, deps) => {
    const from = params.get("fromBlock") ?? "";
    const to = params.get("toBlock") ?? "";
    if (!/^\d{1,12}$/.test(from) || !/^\d{1,12}$/.test(to)) {
      throw new CompatError("fromBlock and toBlock are required block numbers");
    }
    const fromBlock = Number(from);
    const toBlock = Number(to);
    if (toBlock < fromBlock || toBlock - fromBlock > MAX_LOG_BLOCK_SPAN) {
      throw new CompatError(`Block range must cover at most ${MAX_LOG_BLOCK_SPAN} blocks`);
    }
    const hasAddress = (params.get("address") ?? "") !== "";
    const topics: Array<string | null> = [];
    for (let i = 0; i < 4; i++) {
      const topic = params.get(`topic${i}`);
      if (topic == null || topic === "") {
        topics.push(null);
        continue;
      }
      if (!HASH_RE.test(topic)) throw new CompatError(`Invalid topic${i}`);
      topics.push(topic.toLowerCase());
    }
    for (const key of params.keys()) {
      if (/^topic\d_\d_opr$/.test(key) && (params.get(key) ?? "").toLowerCase() !== "and") {
        throw new CompatError("Only 'and' topic operators are supported");
      }
    }
    while (topics.length > 0 && topics[topics.length - 1] === null) topics.pop();
    if (!hasAddress && topics.length === 0) {
      throw new CompatError("Provide an address or at least one topic");
    }
    const filter: Record<string, unknown> = {
      fromBlock: "0x" + fromBlock.toString(16),
      toBlock: "0x" + toBlock.toString(16),
    };
    if (hasAddress) filter["address"] = address(params, "address");
    if (topics.length > 0) filter["topics"] = topics;

    const logs = await deps.rpc("eth_getLogs", [filter]);
    if (!Array.isArray(logs)) throw new CompatError("Unexpected node response", 502);
    if (logs.length === 0) return none("No logs found");
    const rows = (logs as Array<Record<string, unknown>>).slice(0, MAX_LOGS).map((l) => ({
      address: l["address"],
      topics: l["topics"],
      data: l["data"],
      blockNumber: l["blockNumber"],
      transactionHash: l["transactionHash"],
      transactionIndex: l["transactionIndex"],
      logIndex: l["logIndex"],
    }));
    return ok(rows);
  },
};

/** Resolve one compatibility request. Never throws. */
export async function handleCompat(
  params: URLSearchParams,
  deps: CompatDeps,
): Promise<CompatResult> {
  const moduleName = (params.get("module") ?? "").toLowerCase();
  const action = params.get("action") ?? "";
  if (!moduleName || !action) {
    return fail("Params 'module' and 'action' are required parameters", 400);
  }
  const known = SUPPORTED_ACTIONS[moduleName];
  const canonical = known?.find((a) => a.toLowerCase() === action.toLowerCase());
  const handler = canonical ? HANDLERS[`${moduleName}.${canonical}`] : undefined;
  if (!handler) {
    return fail("Unknown or unsupported action; see /docs for the supported list", 400);
  }
  try {
    return await handler(params, deps);
  } catch (e) {
    if (e instanceof CompatError) return fail(e.message, e.status);
    // Node or indexer outage: never a cached healthy answer.
    return fail("Chain data is temporarily unavailable", 502);
  }
}

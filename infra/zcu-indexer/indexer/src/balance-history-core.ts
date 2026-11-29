/** Pure replay validation; no node requests or database writes. */
export const CHAIN_ID = 90031273;
export const GENESIS_HASH = "0x5955f084185288486e2917322958294b47e4a94156f4d02bbb918dfdadcd515a";
export const MAX_ACCOUNTS = 4096;
export const MAX_FRAMES = 8192;
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;

export interface ReplayBlock {
  number: string;
  hash: string;
  parentHash: string;
  timestamp: string;
  miner: string;
  uncles: string[];
  transactions: Array<{ hash: string; from: string; to: string | null }>;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid replay object");
  return value as Record<string, unknown>;
}

export function wei(value: unknown): string {
  if (typeof value !== "string" || !/^(0x[0-9a-f]+|[0-9]+)$/i.test(value))
    throw new Error("Missing or invalid balance");
  const amount = BigInt(value);
  if (amount < 0n || amount >= 2n ** 256n) throw new Error("Balance outside uint256");
  return amount.toString();
}

/** Requires the ORIGINAL export, independently re-initialized to the mainnet genesis hash. */
export function genesisAlloc(value: unknown): Map<string, string> {
  const genesis = object(value);
  const config = object(genesis["config"]);
  if (Number(config["chainId"]) !== CHAIN_ID) throw new Error("Wrong genesis chain ID");
  // DAO-style non-transaction balance mutations are not covered by call tracing.
  if (config["daoForkSupport"] === true)
    throw new Error("DAO balance mutation requires explicit replay support");
  const entries = Object.entries(object(genesis["alloc"]));
  if (entries.length > MAX_ACCOUNTS)
    throw new Error("Genesis account limit exceeded; review capacity before replay");
  const result = new Map<string, string>();
  for (const [key, value] of entries) {
    const address = (key.startsWith("0x") ? key : `0x${key}`).toLowerCase();
    if (!ADDRESS.test(address) || result.has(address))
      throw new Error("Invalid or duplicate genesis account");
    result.set(address, wei(object(value)["balance"]));
  }
  return result;
}

export function assertExtension(block: ReplayBlock, next: number, parent: string | null): void {
  if (
    !HASH.test(block.hash) ||
    !HASH.test(block.parentHash) ||
    Number(BigInt(block.number)) !== next
  )
    throw new Error("Invalid or non-contiguous replay block");
  if (next === 0 ? block.hash.toLowerCase() !== GENESIS_HASH : block.parentHash !== parent)
    throw new Error("Replay does not extend the canonical checkpoint");
  if (!Array.isArray(block.uncles) || block.uncles.length)
    throw new Error("Unsupported uncle reward rules");
  if (!Array.isArray(block.transactions) || block.transactions.length > MAX_ACCOUNTS)
    throw new Error("Invalid or oversized transaction list");
  const timestamp = Number(BigInt(block.timestamp));
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) throw new Error("Invalid block timestamp");
}

/** Native callTracer includes CREATE/CREATE2 and SELFDESTRUCT scopes, including reverted calls.
 * Read FINAL state for every touched account; never add the trace's transfer values.
 * This geth version returns traces in tx order without txHash fields.
 */
export function touchedAccounts(block: ReplayBlock, traceResponse: unknown): string[] {
  if (!Array.isArray(traceResponse) || traceResponse.length !== block.transactions.length)
    throw new Error("Missing transaction traces");
  const addresses = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== "string" || !ADDRESS.test(value))
      throw new Error("Invalid traced account");
    addresses.add(value.toLowerCase());
    if (addresses.size > MAX_ACCOUNTS) throw new Error("Replay account limit exceeded");
  };
  add(block.miner); // Consensus rewards and priority fees are not call frames.
  let frames = 0;
  for (let i = 0; i < block.transactions.length; i++) {
    const tx = block.transactions[i];
    if (!tx) throw new Error("Missing transaction");
    add(tx.from);
    if (tx.to !== null) add(tx.to);
    const envelope = object(traceResponse[i]);
    if (envelope["error"] != null) throw new Error("Trace failed; replay paused");
    const root = object(envelope["result"]);
    if (typeof root["from"] !== "string" || root["from"].toLowerCase() !== tx.from.toLowerCase())
      throw new Error("Trace transaction order mismatch");
    if (
      tx.to !== null &&
      (typeof root["to"] !== "string" || root["to"].toLowerCase() !== tx.to.toLowerCase())
    )
      throw new Error("Trace recipient mismatch");
    const queue: unknown[] = [root];
    while (queue.length) {
      const frame = object(queue.pop());
      if (++frames > MAX_FRAMES) throw new Error("Trace frame limit exceeded");
      if (typeof frame["type"] !== "string") throw new Error("Missing call-frame type");
      add(frame["from"]);
      // A failed CREATE may have no destination. Successful creation must have one.
      if (frame["to"] != null) add(frame["to"]);
      else if (frame["error"] == null) throw new Error("Missing call destination");
      if (frame["calls"] != null) {
        if (!Array.isArray(frame["calls"])) throw new Error("Malformed nested calls");
        if (frame["calls"].length + frames + queue.length > MAX_FRAMES)
          throw new Error("Trace frame limit exceeded");
        queue.push(...frame["calls"]);
      }
    }
  }
  return [...addresses].sort();
}

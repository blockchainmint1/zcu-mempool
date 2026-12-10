// Maps page addresses used by the retired scan.zerochill.com (Blockscout)
// explorer onto this explorer's pages, so old links and wallet "view on
// explorer" buttons keep landing on the right record.

export type LegacyTarget =
  | { to: "/blocks" | "/mempool" | "/richlist" | "/docs" | "/tokens" }
  | { to: "/verify" }
  | { to: "/address/$addr"; addr: string }
  | { to: "/token/$addr"; addr: string }
  | { to: "/tx/$txid"; txid: string }
  | { to: "/block/$hash"; hash: string };

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const HEIGHT_RE = /^\d{1,12}$/;

const STATIC: Record<string, LegacyTarget> = {
  txs: { to: "/blocks" },
  uncles: { to: "/blocks" },
  reorgs: { to: "/blocks" },
  "pending-transactions": { to: "/mempool" },
  accounts: { to: "/richlist" },
  "verified-contracts": { to: "/verify" },
  "api-docs": { to: "/docs" },
  "zcu-rpc-api-docs": { to: "/docs" },
  "eth-rpc-api-docs": { to: "/docs" },
  graphiql: { to: "/docs" },
};

/** Returns the page an old explorer path should open, or null when unknown. */
export function legacyScanTarget(path: string): LegacyTarget | null {
  const parts = path.split("/").filter(Boolean);
  const [head, id, ...rest] = parts;
  if (!head) return null;

  if (!id) return STATIC[head] ?? null;

  if (head === "address" && ADDRESS_RE.test(id)) {
    if (rest[0] === "contract_verifications") return { to: "/verify" };
    // Bare /address/:addr is a real page; only sub-tabs need mapping.
    return rest.length > 0 ? { to: "/address/$addr", addr: id } : null;
  }
  if ((head === "token" || head === "tokens") && ADDRESS_RE.test(id)) {
    return head === "token" && rest.length === 0 ? null : { to: "/token/$addr", addr: id };
  }
  if (head === "tx" && HASH_RE.test(id)) {
    return rest.length > 0 ? { to: "/tx/$txid", txid: id } : null;
  }
  if ((head === "block" || head === "blocks") && (HASH_RE.test(id) || HEIGHT_RE.test(id))) {
    return head === "block" && rest.length === 0 ? null : { to: "/block/$hash", hash: id };
  }
  return null;
}

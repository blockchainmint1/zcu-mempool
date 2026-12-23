import { ZCU_NETWORK } from "./network";

/** Expected server-side chain identity, read per request for Worker env bindings. */
export function expectedChainId(): number {
  const configured = process.env["ZCU_CHAIN_ID"];
  if (!configured) return ZCU_NETWORK.chainId;

  const chainId = Number(configured);
  if (!Number.isSafeInteger(chainId) || chainId <= 0) {
    throw new Error("ZCU_CHAIN_ID must be a positive integer");
  }
  return chainId;
}

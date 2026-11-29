import { touchedAccounts, wei, MAX_ACCOUNTS, type ReplayBlock } from "./balance-history-core.js";

/** Offline acceptance input MUST be independently produced by the audited chain binary,
 * including complete state-diff account discovery, not generated from replay's touched set.
 * An aggregate matching sum is insufficient: omitted opposite transfers can cancel out.
 */
export function assertExactReplayAcceptance(
  block: ReplayBlock,
  traces: unknown,
  independentlyChanged: ReadonlyMap<string, string>,
  replayClosing: ReadonlyMap<string, string>,
): void {
  if (!independentlyChanged.size || independentlyChanged.size > MAX_ACCOUNTS)
    throw new Error("Independent changed-account evidence is missing or oversized");
  const covered = new Set(touchedAccounts(block, traces));
  for (const [address, expected] of independentlyChanged) {
    if (!/^0x[0-9a-f]{40}$/.test(address) || !covered.has(address))
      throw new Error("Independent state change is missing from replay coverage");
    if (wei(replayClosing.get(address)) !== wei(expected))
      throw new Error("Replay closing balance disagrees with independent chain state");
  }
}

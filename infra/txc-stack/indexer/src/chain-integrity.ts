export function confirmedMismatch(localHash: string, nodeHash: string | null): boolean {
  if (!nodeHash) throw new Error("Node block unavailable; keeping local history");
  return localHash !== nodeHash;
}

export async function canonicalHeight(
  hash: string,
  storedHeight: number | undefined,
  load: (hash: string) => Promise<{ height: number }>,
): Promise<number> {
  const height = storedHeight ?? (await load(hash)).height;
  if (!Number.isSafeInteger(height) || height < 0)
    throw new Error("Invalid canonical block height");
  return height;
}

import { idx, map } from "./db.js";
import { getBlockHash, getBlockHeaderHex } from "./rpc.js";

// Persistent hash-keyed cache survives restarts and cannot serve a stale fork's
// header: the canonical hash is always read from the indexer first.
map.exec("CREATE TABLE IF NOT EXISTS headers (hash TEXT PRIMARY KEY, hex TEXT NOT NULL)");
const local = idx.prepare("SELECT hash FROM blocks WHERE height = ?");
const cached = map.prepare("SELECT hex FROM headers WHERE hash = ?");
const store = map.prepare("INSERT OR IGNORE INTO headers (hash, hex) VALUES (?, ?)");
const pending = new Map<string, Promise<string>>();

export async function headerAt(height: number): Promise<string> {
  if (!Number.isSafeInteger(height) || height < 0) throw new Error("Invalid height");
  const row = local.get(height) as { hash: string } | undefined;
  const hash = row?.hash ?? (await getBlockHash(height));
  const hit = cached.get(hash) as { hex: string } | undefined;
  if (hit) return hit.hex;
  const existing = pending.get(hash);
  if (existing) return existing;
  if (pending.size >= 32) throw new Error("Header service busy; retry shortly");
  const promise = getBlockHeaderHex(hash)
    .then((hex) => {
      if (!/^[0-9a-f]{160}$/i.test(hex)) throw new Error("Invalid node header");
      store.run(hash, hex);
      return hex;
    })
    .finally(() => pending.delete(hash));
  pending.set(hash, promise);
  return promise;
}

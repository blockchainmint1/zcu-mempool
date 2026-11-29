/** Separate archive endpoint only. No public-node fallback, queues, or unbounded responses. */
const MAX_RESPONSE = 16 * 1024 * 1024;

export function archiveClient(url: string, token?: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
    throw new Error("Invalid archive URL");
  if (parsed.hostname === "node-zcu.honest.money")
    throw new Error("Replay must not use the live public node");
  if (parsed.username || parsed.password) throw new Error("Archive URL credentials are forbidden");
  if (token && (!/^[A-Za-z0-9._~+/-]+=*$/.test(token) || token.length > 4096))
    throw new Error("Invalid archive bearer token");
  // Bearer authentication augments private-network isolation; it never replaces it.
  if (token && parsed.protocol !== "https:")
    throw new Error("Authenticated archive endpoint requires HTTPS");
  async function request(body: unknown, signal: AbortSignal): Promise<unknown> {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      redirect: "error", // Never follow a redirect to another node or leak its bearer credential.
      body: JSON.stringify(body),
      signal,
    });
    if (!response.ok || !response.body) throw new Error("Archive request unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > MAX_RESPONSE) throw new Error("Archive response limit exceeded");
        chunks.push(part.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }
  async function call<T>(method: string, params: unknown[], signal: AbortSignal): Promise<T> {
    const envelope = (await request({ jsonrpc: "2.0", id: 1, method, params }, signal)) as {
      result?: T;
      error?: unknown;
    };
    if (envelope.error || envelope.result == null) throw new Error(`Archive ${method} failed`);
    return envelope.result;
  }
  async function balances(
    addresses: string[],
    hash: string,
    signal: AbortSignal,
  ): Promise<string[]> {
    const values: string[] = [];
    for (let offset = 0; offset < addresses.length; offset += 32) {
      const batch = addresses.slice(offset, offset + 32);
      const out = (await request(
        batch.map((address, id) => ({
          jsonrpc: "2.0",
          id,
          method: "eth_getBalance",
          params: [address, { blockHash: hash, requireCanonical: true }],
        })),
        signal,
      )) as Array<{ id: number; result?: string; error?: unknown }>;
      if (!Array.isArray(out) || out.length !== batch.length)
        throw new Error("Incomplete archive balances");
      const map = new Map<number, string>();
      for (const entry of out) {
        if (
          !Number.isInteger(entry.id) ||
          entry.id < 0 ||
          entry.id >= batch.length ||
          map.has(entry.id) ||
          entry.error ||
          typeof entry.result !== "string"
        )
          throw new Error("Missing or invalid archive balance");
        map.set(entry.id, entry.result);
      }
      for (let i = 0; i < batch.length; i++) {
        const value = map.get(i);
        if (value == null) throw new Error("Missing archive balance");
        values.push(value);
      }
    }
    return values;
  }
  return { call, balances };
}

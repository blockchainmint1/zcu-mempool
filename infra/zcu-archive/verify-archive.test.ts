import { describe, expect, test } from "bun:test";

const GENESIS_HASH = "0x5955f084185288486e2917322958294b47e4a94156f4d02bbb918dfdadcd515a";
const TIP_HASH = `0x${"11".repeat(32)}`;
const script = new URL("./verify_archive.py", import.meta.url).pathname;
const genesis = new URL("./config/genesis.json", import.meta.url).pathname;

type Block = { hash: string; number: string; transactions: string[] };

function mockNode(chainId: string, tipHash: string) {
  const blocks: Record<string, Block> = {
    "0x0": { hash: GENESIS_HASH, number: "0x0", transactions: [] },
    "0x1": { hash: tipHash, number: "0x1", transactions: [] },
  };
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const body = (await request.json()) as { id: number; method: string; params: unknown[] };
      let result: unknown;
      switch (body.method) {
        case "eth_chainId":
          result = chainId;
          break;
        case "eth_blockNumber":
          result = "0x1";
          break;
        case "eth_getBlockByNumber":
          result = blocks[String(body.params[0])] ?? null;
          break;
        case "net_peerCount":
          result = "0x1";
          break;
        case "eth_syncing":
          result = false;
          break;
        case "eth_getBalance":
          result = "0x0";
          break;
        default:
          return Response.json({
            jsonrpc: "2.0",
            id: body.id,
            error: { code: -32601, message: "unknown" },
          });
      }
      return Response.json({ jsonrpc: "2.0", id: body.id, result });
    },
  });
}

async function runWithNodes(options: { chainId?: string; publicTipHash?: string } = {}) {
  const archive = mockNode(options.chainId ?? "0x55dc4a9", TIP_HASH);
  const publicNode = mockNode("0x55dc4a9", options.publicTipHash ?? TIP_HASH);
  try {
    const proc = Bun.spawn(
      [
        "python3",
        script,
        "--rpc",
        `http://127.0.0.1:${archive.port}`,
        "--public-rpc",
        `http://127.0.0.1:${publicNode.port}`,
        "--genesis",
        genesis,
        "--data-dir",
        "/tmp",
        "--require-synced",
      ],
      { stdout: "pipe", stderr: "pipe" },
    );
    const [code, stdout, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    return { code, stdout, stderr };
  } finally {
    archive.stop(true);
    publicNode.stop(true);
  }
}

describe("archive acceptance client", () => {
  test("accepts exact chain identity, canonical tip, peers and historical state", async () => {
    const result = await runWithNodes();
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("Identity OK: chain 90031273");
    expect(result.stdout).toContain("Historical state OK");
    expect(result.stdout).toContain("Archive acceptance passed");
  });

  test("rejects a node on the wrong chain before accepting history", async () => {
    const result = await runWithNodes({ chainId: "0x1" });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Archive chain ID mismatch");
  });

  test("rejects a canonical hash disagreement at the same height", async () => {
    const result = await runWithNodes({ publicTipHash: `0x${"22".repeat(32)}` });
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Archive and public chain disagree at the archive tip");
  });
});

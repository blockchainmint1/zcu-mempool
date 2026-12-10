// HTTP API over the ZCU index; compilation is delegated to an isolated service.
//
// Reads cannot mutate indexed chain history. Verification writes only matched
// source and ABI records, and never compiles on this process's event loop.

import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import pg from "pg";
import {
  tokenList,
  tokenSummary,
  tokenHolders,
  tokenTransfers,
  addressTokenBalances,
} from "./tokens.js";
import { getContract, listCompilers, verifyContract, VerifyError } from "./verify.js";
import { readBalanceHistory } from "./balance-history.js";

const { Pool } = pg;

pg.types.setTypeParser(1700, (v: string) => v); // numeric -> string (wei)
pg.types.setTypeParser(20, (v: string) => Number(v)); // int8 -> number

const pool = new Pool({
  connectionString: process.env["DATABASE_URL"],
  max: Number(process.env["PG_POOL_MAX"] ?? 10),
});

const PORT = Number(process.env["PORT"] ?? 8080);
const TOKEN = process.env["API_TOKEN"] ?? "";
const MAX_PAGE_SIZE = 100;

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

// ---------- helpers ----------

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

function authorized(req: http.IncomingMessage): boolean {
  if (!TOKEN) return false; // fail closed, including accidentally unconfigured deployments
  const header = req.headers["authorization"];
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(TOKEN);
  if (given.length !== expected.length) return false;
  return timingSafeEqual(given, expected);
}

function intParam(v: string | null, fallback: number, min: number, max: number): number {
  // Number(null) and Number("") are both 0, which would silently clamp an
  // absent param to `min` instead of using the intended default.
  if (v === null || v.trim() === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

/** 32-byte left-padded address, as it appears in a log topic. */
function topicForAddress(addr: string): string {
  return "0x" + "0".repeat(24) + addr.toLowerCase().slice(2);
}

// ---------- queries ----------

async function addressTxs(addr: string, page: number, pageSize: number) {
  const offset = (page - 1) * pageSize;

  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query<{ total: number }>(
      `SELECT count(*)::bigint AS total
         FROM transactions
        WHERE from_addr = $1 OR to_addr = $1`,
      [addr],
    ),
    pool.query(
      `SELECT hash, block_number, tx_index, from_addr, to_addr, value,
              gas, gas_used, gas_price, fee_wei, status, nonce,
              method_id, contract_address, timestamp
         FROM transactions
        WHERE from_addr = $1 OR to_addr = $1
        ORDER BY block_number DESC, tx_index DESC
        LIMIT $2 OFFSET $3`,
      [addr, pageSize, offset],
    ),
  ]);

  const total = countRows[0]?.total ?? 0;

  return {
    address: addr,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    transactions: rows.map((r) => ({
      hash: r.hash,
      blockNumber: r.block_number,
      transactionIndex: r.tx_index,
      from: r.from_addr,
      to: r.to_addr,
      value: r.value,
      gas: r.gas,
      gasUsed: r.gas_used,
      gasPrice: r.gas_price,
      fee: r.fee_wei,
      status: r.status,
      nonce: r.nonce,
      methodId: r.method_id,
      contractAddress: r.contract_address,
      timestamp: r.timestamp,
      direction: r.from_addr === addr ? ("out" as const) : ("in" as const),
    })),
  };
}

async function addressSummary(addr: string) {
  const { rows } = await pool.query(
    `SELECT address, first_seen_block, last_seen_block, tx_count,
            is_contract, balance_wei, balance_updated_at
       FROM addresses
      WHERE address = $1`,
    [addr],
  );
  const r = rows[0];
  if (!r) {
    return {
      address: addr,
      known: false,
      txCount: 0,
      isContract: false,
      firstSeenBlock: null,
      lastSeenBlock: null,
    };
  }
  return {
    address: r.address,
    known: true,
    txCount: r.tx_count,
    isContract: r.is_contract,
    balance: r.balance_wei,
    firstSeenBlock: r.first_seen_block,
    lastSeenBlock: r.last_seen_block,
    balanceUpdatedAt: r.balance_updated_at,
  };
}

async function addressTokenTransfers(addr: string, page: number, pageSize: number) {
  const topic = topicForAddress(addr);
  const offset = (page - 1) * pageSize;

  const [{ rows: countRows }, { rows }] = await Promise.all([
    pool.query<{ total: number }>(
      `SELECT count(*)::bigint AS total
         FROM logs
        WHERE topic0 = $1 AND (topic1 = $2 OR topic2 = $2)`,
      [TRANSFER_TOPIC, topic],
    ),
    pool.query(
      `SELECT l.tx_hash, l.block_number, l.log_index, l.address,
              l.topic1, l.topic2, l.topic3, l.data, l.timestamp, m.decimals, m.symbol
         FROM logs l LEFT JOIN token_meta m ON m.address = l.address
        WHERE l.topic0 = $1 AND (l.topic1 = $2 OR l.topic2 = $2)
        ORDER BY l.block_number DESC, l.log_index DESC
        LIMIT $3 OFFSET $4`,
      [TRANSFER_TOPIC, topic, pageSize, offset],
    ),
  ]);

  const total = countRows[0]?.total ?? 0;

  return {
    address: addr,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    transfers: rows.map((r) => {
      const from = r.topic1 ? "0x" + String(r.topic1).slice(26) : null;
      const to = r.topic2 ? "0x" + String(r.topic2).slice(26) : null;
      // ERC-20 puts the amount in data; ERC-721 puts the tokenId in topic3.
      const isNft = r.topic3 != null;
      return {
        txHash: r.tx_hash,
        blockNumber: r.block_number,
        logIndex: r.log_index,
        token: r.address,
        decimals: r.decimals ?? null,
        symbol: r.symbol ?? null,
        from,
        to,
        value: isNft ? null : r.data && r.data !== "0x" ? BigInt(r.data).toString() : "0",
        tokenId: isNft ? BigInt(r.topic3).toString() : null,
        type: isNft ? ("erc721" as const) : ("erc20" as const),
        timestamp: r.timestamp,
        direction: from === addr ? ("out" as const) : ("in" as const),
      };
    }),
  };
}

async function richlist(limit: number, offset: number) {
  const [{ rows: totalRows }, { rows }] = await Promise.all([
    pool.query<{ supply: string }>(
      `SELECT COALESCE(sum(balance_wei), 0)::text AS supply FROM addresses`,
    ),
    pool.query(
      `SELECT address, balance_wei, tx_count, is_contract, first_seen_block
         FROM addresses
        WHERE balance_wei > 0
        ORDER BY balance_wei DESC
        LIMIT $1 OFFSET $2`,
      [limit, offset],
    ),
  ]);

  const indexedSupply = totalRows[0]?.supply ?? "0";
  const supply = BigInt(indexedSupply);

  return {
    indexedSupply,
    holders: rows.map((r, i) => {
      const bal = BigInt(r.balance_wei);
      return {
        rank: offset + i + 1,
        address: r.address,
        balance: r.balance_wei,
        // Share of indexed supply, in basis points, to avoid float drift.
        shareBps: supply > 0n ? Number((bal * 10_000n) / supply) : 0,
        txCount: r.tx_count,
        isContract: r.is_contract,
        firstSeenBlock: r.first_seen_block,
      };
    }),
  };
}

async function stats() {
  const { rows } = await pool.query(
    `SELECT
       (SELECT last_indexed_block FROM index_state WHERE id = 1) AS last_indexed_block,
       (SELECT count(*)::bigint FROM blocks)       AS block_count,
       (SELECT count(*)::bigint FROM transactions) AS tx_count,
       (SELECT count(*)::bigint FROM addresses)    AS address_count,
       (SELECT count(*)::bigint FROM logs)         AS log_count,
       (SELECT max(timestamp) FROM blocks)         AS latest_timestamp`,
  );
  const r = rows[0];
  return {
    lastIndexedBlock: r.last_indexed_block,
    blockCount: r.block_count,
    txCount: r.tx_count,
    addressCount: r.address_count,
    logCount: r.log_count,
    latestBlockTimestamp: r.latest_timestamp,
  };
}

type BlockTimeWindow = "1d" | "7d" | "30d";

const BLOCK_TIME_WINDOWS: Record<BlockTimeWindow, { seconds: number; bucketSeconds: number }> = {
  "1d": { seconds: 24 * 3600, bucketSeconds: 15 * 60 },
  "7d": { seconds: 7 * 24 * 3600, bucketSeconds: 2 * 3600 },
  "30d": { seconds: 30 * 24 * 3600, bucketSeconds: 8 * 3600 },
};

async function blockTimes(window: BlockTimeWindow, perBlock: boolean) {
  const targetBlockTimeSec = 180; // 3-minute target; keep equal to ZCU_NETWORK.blockTimeSec in the explorer
  const config = BLOCK_TIME_WINDOWS[window];

  if (perBlock) {
    const { rows } = await pool.query<{ number: number; timestamp: number }>(
      `SELECT number, timestamp
         FROM blocks
        ORDER BY number DESC
        LIMIT 106`,
    );
    const ordered = rows.reverse();
    const series = ordered.slice(1).flatMap((block, i) => {
      const interval = block.timestamp - ordered[i]!.timestamp;
      return interval >= 0 && interval < 24 * 3600
        ? [{ timestamp: block.timestamp, height: block.number, avg: interval }]
        : [];
    });
    const values = series.map((point) => point.avg);
    if (values.length === 0) throw new Error("No block intervals available");
    return {
      window: "blocks",
      targetBlockTimeSec,
      avgBlockTimeSec: values.reduce((sum, value) => sum + value, 0) / values.length,
      fastestSec: Math.min(...values),
      slowestSec: Math.max(...values),
      sampledIntervals: values.length,
      series,
    };
  }

  const cutoff = Math.floor(Date.now() / 1000) - config.seconds;
  const { rows } = await pool.query<{
    timestamp: number;
    avg: number;
    min: number;
    max: number;
    samples: number;
  }>(
    `WITH intervals AS (
       SELECT timestamp,
              timestamp - lag(timestamp) OVER (ORDER BY number) AS interval_sec
         FROM blocks
     ), valid AS (
       SELECT timestamp, interval_sec
         FROM intervals
        WHERE timestamp >= $1
          AND interval_sec >= 0
          AND interval_sec < 86400
     )
     SELECT (floor(timestamp / $2) * $2)::bigint AS timestamp,
            avg(interval_sec)::float8 AS avg,
            min(interval_sec)::bigint AS min,
            max(interval_sec)::bigint AS max,
            count(*)::bigint AS samples
       FROM valid
      GROUP BY floor(timestamp / $2)
      ORDER BY timestamp`,
    [cutoff, config.bucketSeconds],
  );
  if (rows.length === 0) throw new Error("No block intervals available");

  const sampledIntervals = rows.reduce((sum, row) => sum + row.samples, 0);
  const weightedTotal = rows.reduce((sum, row) => sum + row.avg * row.samples, 0);
  return {
    window,
    targetBlockTimeSec,
    avgBlockTimeSec: weightedTotal / sampledIntervals,
    fastestSec: Math.min(...rows.map((row) => row.min)),
    slowestSec: Math.max(...rows.map((row) => row.max)),
    sampledIntervals,
    series: rows.map(({ timestamp, avg, min, max }) => ({ timestamp, avg, min, max })),
  };
}

// ---------- router ----------

const MAX_BODY_BYTES = 1_000_000;
let healthProbe: { until: number; value: Promise<boolean> } | null = null;
function databaseHealthy(): Promise<boolean> {
  if (healthProbe && Date.now() < healthProbe.until) return healthProbe.value;
  const value = pool.query("SELECT 1").then(
    () => true,
    () => false,
  );
  healthProbe = { until: Date.now() + 5000, value };
  return value;
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname.replace(/\/+$/, "") || "/";

  if (req.method !== "GET" && req.method !== "POST") {
    return json(res, 405, { error: "Method not allowed" });
  }

  // Unauthenticated liveness probe for docker healthcheck.
  if (path === "/health") {
    const ok = await databaseHealthy();
    return json(res, ok ? 200 : 503, { ok });
  }

  if (!authorized(req)) return json(res, 401, { error: "Unauthorized" });

  try {
    // Verification is the only write path in this service.
    if (req.method === "POST") {
      if (path !== "/verify") return json(res, 404, { error: "Not found" });
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        return json(res, 400, { error: "Invalid JSON body" });
      }
      try {
        const result = await verifyContract(pool, {
          address: String(body["address"] ?? ""),
          name: String(body["name"] ?? ""),
          compilerVersion: String(body["compilerVersion"] ?? ""),
          source: String(body["source"] ?? ""),
          optimization: !!body["optimization"],
          optimizationRuns: Number(body["optimizationRuns"] ?? 200),
          evmVersion: body["evmVersion"] ? String(body["evmVersion"]) : null,
          license: body["license"] ? String(body["license"]) : null,
          constructorArguments: body["constructorArguments"]
            ? String(body["constructorArguments"])
            : null,
        });
        return json(res, 200, result);
      } catch (e) {
        if (e instanceof VerifyError) return json(res, e.status, { error: e.message });
        throw e;
      }
    }

    const page = intParam(url.searchParams.get("page"), 1, 1, 100_000);
    const pageSize = intParam(url.searchParams.get("pageSize"), 25, 1, MAX_PAGE_SIZE);
    const limit = intParam(url.searchParams.get("limit"), 100, 1, 500);
    const offset = intParam(url.searchParams.get("offset"), 0, 0, 1_000_000);

    if (path === "/stats") return json(res, 200, await stats());

    // Cheap authenticated checkpoint read; do not scan chain tables for browser polling.
    if (path === "/status") {
      const { rows } = await pool.query<{ last_indexed_block: number; updated_at: Date }>(
        "SELECT last_indexed_block, updated_at FROM index_state WHERE id = 1",
      );
      const checkpoint = rows[0];
      if (!checkpoint) return json(res, 503, { error: "Indexer checkpoint unavailable" });
      return json(res, 200, {
        lastIndexedBlock: checkpoint.last_indexed_block,
        updatedAt: checkpoint.updated_at.toISOString(),
      });
    }

    if (path === "/block-times") {
      const requested = url.searchParams.get("window") ?? "7d";
      if (!(requested in BLOCK_TIME_WINDOWS)) {
        return json(res, 400, { error: "Invalid window — use 1d, 7d, or 30d" });
      }
      return json(
        res,
        200,
        await blockTimes(requested as BlockTimeWindow, url.searchParams.get("mode") === "blocks"),
      );
    }

    if (path === "/richlist") return json(res, 200, await richlist(limit, offset));

    if (path === "/tokens") return json(res, 200, await tokenList(pool, page, pageSize));

    if (path === "/verify/compilers") return json(res, 200, await listCompilers());

    const tokenMatch = /^\/token\/(0x[0-9a-fA-F]{40})(\/holders|\/transfers)?$/.exec(path);
    if (tokenMatch) {
      const token = tokenMatch[1]!.toLowerCase();
      const sub = tokenMatch[2];
      if (sub === "/holders") return json(res, 200, await tokenHolders(pool, token, limit, offset));
      if (sub === "/transfers")
        return json(res, 200, await tokenTransfers(pool, token, page, pageSize));
      const summary = await tokenSummary(pool, token);
      if (!summary) return json(res, 404, { error: "Unknown token" });
      return json(res, 200, summary);
    }

    const contractMatch = /^\/contract\/(0x[0-9a-fA-F]{40})$/.exec(path);
    if (contractMatch) {
      return json(res, 200, await getContract(pool, contractMatch[1]!.toLowerCase()));
    }

    const addrMatch =
      /^\/address\/(0x[0-9a-fA-F]{40})(\/txs|\/tokens|\/balances|\/balance-history)?$/.exec(path);
    if (addrMatch) {
      const matched = addrMatch[1];
      if (!matched) return json(res, 400, { error: "Invalid address" });
      const addr = matched.toLowerCase();
      if (!ADDRESS_RE.test(addr)) return json(res, 400, { error: "Invalid address" });

      const sub = addrMatch[2];
      if (sub === "/balance-history") {
        const window = url.searchParams.get("window") ?? "all";
        const rawLimit = url.searchParams.get("limit") ?? "256";
        if (
          (window !== "7d" && window !== "30d" && window !== "all") ||
          !/^\d{1,3}$/.test(rawLimit) ||
          Number(rawLimit) < 2 ||
          Number(rawLimit) > 500
        )
          return json(res, 400, { error: "window must be 7d, 30d or all; limit must be 2–500" });
        try {
          const result = await readBalanceHistory(pool, addr, window, Number(rawLimit));
          return result
            ? json(res, 200, result)
            : json(res, 503, { error: "Balance replay has not started" });
        } catch {
          return json(res, 503, { error: "Indexed balance history unavailable" });
        }
      }
      if (sub === "/txs") return json(res, 200, await addressTxs(addr, page, pageSize));
      if (sub === "/tokens")
        return json(res, 200, await addressTokenTransfers(addr, page, pageSize));
      if (sub === "/balances") return json(res, 200, await addressTokenBalances(pool, addr));
      return json(res, 200, await addressSummary(addr));
    }

    return json(res, 404, { error: "Not found" });
  } catch (e) {
    console.error("request error:", e);
    return json(res, 500, { error: "Internal error" });
  }
});

server.listen(PORT, () => {
  console.log(
    `zcu-indexer-api listening on :${PORT} (${TOKEN ? "authentication enabled" : "authentication unconfigured; protected requests denied"})`,
  );
});
server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    server.close(() => void pool.end().finally(() => process.exit(0)));
  });
}

// Normalized DTOs served by this app's /api/v1/* surface.
//
// Deliberately NOT raw geth shapes: hex quantities are decoded to numbers
// where they are known to be small (heights, gas, counts, timestamps) and
// kept as decimal strings where they can exceed Number.MAX_SAFE_INTEGER
// (wei values, difficulty). The client never has to touch BigInt parsing of
// 0x strings, and JSON round-trips losslessly.

export interface ZcuBlock {
  number: number;
  hash: string;
  parentHash: string;
  timestamp: number;
  miner: string;
  /** Decimal string — Scrypt difficulty can exceed 2^53. */
  difficulty: string;
  totalDifficulty: string;
  gasUsed: number;
  gasLimit: number;
  /** Wei, decimal string. Null on a pre-London-style block with no base fee. */
  baseFeePerGas: string | null;
  size: number;
  txCount: number;
  nonce: string;
  extraData: string;
  stateRoot: string;
  /** Sum of gasUsed × effectiveGasPrice across the block, in wei. */
  feesWei?: string;
}

export interface ZcuLog {
  address: string;
  topics: string[];
  data: string;
  logIndex: number;
}

export interface ZcuTx {
  hash: string;
  blockNumber: number | null;
  blockHash: string | null;
  /** Position in the block; null while pending. */
  txIndex: number | null;
  from: string;
  /** Null for a contract-creation transaction. */
  to: string | null;
  /** Wei, decimal string. */
  value: string;
  /** Wei per gas, decimal string. */
  gasPrice: string;
  maxFeePerGas: string | null;
  maxPriorityFeePerGas: string | null;
  gas: number;
  gasUsed: number | null;
  /** Wei, decimal string — gasUsed × effectiveGasPrice. */
  feeWei: string | null;
  /** 1 = success, 0 = reverted, null = pending. */
  status: number | null;
  nonce: number;
  input: string;
  /** First 4 bytes of input, when it looks like a contract call. */
  methodId: string | null;
  /** Set when this tx deployed a contract. */
  contractAddress: string | null;
  /** Block timestamp; null while pending. */
  timestamp: number | null;
  logs: ZcuLog[];
}

export interface ZcuAddress {
  address: string;
  /** Wei, decimal string. */
  balance: string;
  /** Outbound transaction count (account nonce). */
  nonce: number;
  isContract: boolean;
  codeSize: number;
}

export interface ZcuPendingTx {
  hash: string;
  from: string;
  to: string | null;
  value: string;
  gasPrice: string;
  gas: number;
  nonce: number;
  /** "pending" = ready to mine, "queued" = nonce gap, waiting. */
  state: "pending" | "queued";
}

export interface ZcuMempool {
  pending: number;
  queued: number;
  txs: ZcuPendingTx[];
  /** Gas-price histogram buckets, cheapest first. */
  /** maxGwei is null for the open-ended top bucket. */
  buckets: Array<{ minGwei: number; maxGwei: number | null; count: number; gasTotal: number }>;
}

export interface ZcuChainInfo {
  chainId: number;
  tipHeight: number;
  tipHash: string;
  tipTimestamp: number;
  gasPriceWei: string;
  peerCount: number;
  syncing: boolean;
}

export interface ZcuHashrate {
  /** Estimated network hashrate in H/s, from difficulty ÷ mean block time. */
  hashrate: number;
  difficulty: string;
  avgBlockTimeSec: number;
  sampleBlocks: number;
  series: Array<{ timestamp: number; height: number; difficulty: number; blockTimeSec: number }>;
}

export interface ZcuBlockTimePoint {
  timestamp: number;
  height?: number;
  avg: number;
  min?: number;
  max?: number;
}

export interface ZcuBlockTimes {
  window: "blocks" | "1d" | "7d" | "30d";
  requestedWindow?: "blocks" | "1d" | "7d" | "30d";
  source?: "indexer" | "live-node";
  fallback?: boolean;
  targetBlockTimeSec: number;
  avgBlockTimeSec: number;
  fastestSec: number;
  slowestSec: number;
  sampledIntervals: number;
  series: ZcuBlockTimePoint[];
}

export interface ZcuHistoryStatus {
  available: boolean;
  tipHeight: number | null;
  lastIndexedBlock: number | null;
  lagBlocks: number | null;
  updatedAt: string | null;
}

export interface ZcuMiner {
  address: string;
  blockCount: number;
  share: number;
}

// ---------- indexer-backed history ----------

export interface ZcuAddressTx {
  hash: string;
  blockNumber: number;
  transactionIndex: number;
  from: string;
  to: string | null;
  value: string;
  gas: number;
  gasUsed: number | null;
  gasPrice: string;
  fee: string | null;
  status: number | null;
  nonce: number;
  methodId: string | null;
  contractAddress: string | null;
  timestamp: number;
  direction: "in" | "out";
}

export interface ZcuAddressHistory {
  /** False when the indexer is unconfigured or unreachable. */
  available: boolean;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  transactions: ZcuAddressTx[];
}

/** getAddress() plus indexer history, as served by /api/v1/address/:addr. */
export interface ZcuAddressDetail extends ZcuAddress {
  history: ZcuAddressHistory;
}

export interface ZcuTokenTransfer {
  txHash: string;
  blockNumber: number;
  logIndex: number;
  token: string;
  decimals?: number | null;
  symbol?: string | null;
  from: string | null;
  to: string | null;
  value: string | null;
  tokenId: string | null;
  type: "erc20" | "erc721";
  timestamp: number;
  direction: "in" | "out";
}

export interface ZcuTokenTransferPage {
  address: string;
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  transfers: ZcuTokenTransfer[];
}

export interface ZcuHolder {
  rank: number;
  address: string;
  balance: string;
  /** Share of indexed supply in basis points (10000 = 100%). */
  shareBps: number;
  txCount: number;
  isContract: boolean;
  firstSeenBlock: number;
}

export interface ZcuRichlist {
  indexedSupply: string;
  holders: ZcuHolder[];
}

// ---------- tokens ----------

export interface ZcuTokenMeta {
  address: string;
  type: "erc20" | "erc721" | "unknown";
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  totalSupply: string | null;
  firstSeenBlock: number | null;
}

export interface ZcuTokenListItem extends ZcuTokenMeta {
  transferCount: number;
  firstBlock: number;
  lastBlock: number;
  lastTransferAt: number;
}

export interface ZcuTokenList {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  tokens: ZcuTokenListItem[];
}

export interface ZcuTokenHolder {
  rank: number;
  address: string;
  balance: string;
  shareBps: number;
}

export interface ZcuTokenDetail {
  token: ZcuTokenMeta & {
    transferCount: number;
    holderCount: number;
    firstBlock: number | null;
    lastBlock: number | null;
    lastTransferAt: number | null;
    holdersTruncated: boolean;
  };
  holders: {
    holderCount: number;
    circulating: string;
    truncated: boolean;
    holders: ZcuTokenHolder[];
  } | null;
  transfers: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    transfers: {
      txHash: string;
      blockNumber: number;
      logIndex: number;
      from: string | null;
      to: string | null;
      value: string | null;
      tokenId: string | null;
      type: "erc20" | "erc721";
      timestamp: number;
    }[];
  } | null;
}

// ---------- verified contracts ----------

export type ZcuContract =
  | { address: string; verified: false }
  | {
      address: string;
      verified: true;
      name: string;
      compilerVersion: string;
      evmVersion: string | null;
      optimization: boolean;
      optimizationRuns: number | null;
      license: string | null;
      sourceCode: string;
      abi: unknown[];
      constructorArguments: string | null;
      verifiedAt: string;
    };

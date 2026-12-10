export interface Endpoint {
  method: "GET" | "POST" | "RPC";
  path: string;
  summary: string;
  example?: string; // example JSON response (string, may be truncated)
}

export interface EndpointGroup {
  id: string;
  title: string;
  description: string;
  endpoints: Endpoint[];
}

export const REST_GROUPS: EndpointGroup[] = [
  {
    id: "chain",
    title: "Chain & blocks",
    description: "Chain tip, block summaries and block transaction lists.",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/chain",
        summary: "Chain tip, suggested gas price, peer count and sync state.",
        example: `{\n  "chainId": 90031273,\n  "tipHeight": 26347,\n  "tipHash": "0x…",\n  "tipTimestamp": 1782205885,\n  "gasPriceWei": "1000000000",\n  "peerCount": 6,\n  "syncing": false\n}`,
      },
      {
        method: "GET",
        path: "/api/v1/blocks/tip/height",
        summary: "Latest block height (plain text).",
        example: `26347`,
      },
      {
        method: "GET",
        path: "/api/v1/blocks?count=25&before=26000",
        summary:
          "Block summaries, newest first. `count` max 100. `before` walks backwards from a height for pagination.",
      },
      {
        method: "GET",
        path: "/api/v1/block/:id",
        summary: "Block by decimal height or 0x block hash. `latest` also works.",
        example: `{\n  "number": 26347,\n  "hash": "0x…",\n  "miner": "0x…",\n  "difficulty": "1032144",\n  "gasUsed": 21000,\n  "gasLimit": 8000000,\n  "baseFeePerGas": null,\n  "txCount": 1\n}`,
      },
      {
        method: "GET",
        path: "/api/v1/block/:id/txs",
        summary:
          "Block plus every transaction in it, with receipts already merged in (status, gasUsed, feeWei, logs).",
      },
    ],
  },
  {
    id: "tx",
    title: "Transactions",
    description: "Transaction lookup with receipt and event logs merged.",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/tx/:hash",
        summary:
          "Full transaction: from, to, value, gas, effective fee, status, methodId, contractAddress and logs. Pending transactions return with `status: null`.",
        example: `{\n  "hash": "0x…",\n  "blockNumber": 26340,\n  "from": "0x…",\n  "to": "0x…",\n  "value": "1000000000000000000",\n  "gasPrice": "1000000000",\n  "gasUsed": 21000,\n  "feeWei": "21000000000000",\n  "status": 1,\n  "logs": []\n}`,
      },
    ],
  },
  {
    id: "address",
    title: "Accounts",
    description: "Live account state read straight from the node.",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/address/:addr",
        summary:
          "Live balance and nonce, contract-code status, and indexed sent/received history. History availability is explicit during indexer outages. Supports page and pageSize (max 100).",
        example: `{\n  "address": "0x…",\n  "balance": "412500000000000000000",\n  "nonce": 17,\n  "isContract": false,\n  "codeSize": 0,\n  "history": { "available": true, "page": 1, "pageSize": 25, "total": 17, "totalPages": 1, "transactions": [] }\n}`,
      },
      {
        method: "GET",
        path: "/api/v1/address/:addr/tokens?page=1&pageSize=25",
        summary:
          "Indexed token transfers, including token decimals and symbol when known. ERC-20 values remain decimal base-unit strings; ERC-721 entries carry tokenId.",
      },
      {
        method: "GET",
        path: "/api/v1/address/:addr/balance-history?blocks=128",
        summary:
          "Balance history: window=7d, 30d or all uses the optional archive-replay indexer (256 exact closing-balance samples maximum). Coverage reports the replay checkpoint and lag relative to the chain index. Without indexed history, returns source=live-node, window=recent-blocks and the original requestedWindow. Recent reads accept blocks=32 or 128 only, at most 32 samples; values are decimal wei strings pinned to canonical hashes. Missing samples are explicit, and unavailable data returns a non-cacheable 503. Indexed responses are no-store.",
      },
    ],
  },
  {
    id: "history-tokens",
    title: "History, tokens & contracts",
    description:
      "Historical reads require the dedicated indexer. An unavailable indexer returns a non-cacheable error, not invented empty results.",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/indexer-status",
        summary:
          "History checkpoint and lag relative to the live tip. Unavailable status is explicit; no private server details or row-count scans are exposed.",
      },
      {
        method: "GET",
        path: "/api/v1/block-times?window=7d",
        summary:
          "Average, fastest and slowest block times and bucketed history. window: 1d, 7d, or 30d; mode=blocks returns recent per-block intervals. source and fallback identify coverage: live fallback returns window=blocks and retains requestedWindow, never claiming a full historical window.",
      },
      {
        method: "GET",
        path: "/api/v1/richlist?limit=100&offset=0",
        summary:
          "Indexed ZCU holders, balances, shares and transaction counts. limit max 500; balances refresh independently of block history.",
      },
      {
        method: "GET",
        path: "/api/v1/tokens?page=1&pageSize=50",
        summary: "Discovered tokens, metadata and transfer counts. pageSize max 100.",
      },
      {
        method: "GET",
        path: "/api/v1/token/:addr?page=1&pageSize=25&holders=25",
        summary:
          "Token metadata, transfer history and ranked holders. holders max 200. Truncation flags identify bounded holder scans.",
      },
      {
        method: "GET",
        path: "/api/v1/contract/:addr",
        summary:
          "Verification status; verified contracts include public source, compiler settings, ABI, licence and verification date.",
      },
      {
        method: "GET",
        path: "/api/v1/verify",
        summary: "Available stable Solidity compiler releases.",
      },
      {
        method: "POST",
        path: "/api/v1/verify",
        summary:
          "Submit address, name, compilerVersion and source (Solidity or standard JSON). Source max 500 KB, total JSON max 1 MB. Optional optimizer settings, licence and constructor arguments. One isolated compilation at a time; busy submissions return 429 and can be retried.",
      },
    ],
  },
  {
    id: "mempool",
    title: "Txpool",
    description: "Pending and queued transactions waiting to be mined.",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/mempool",
        summary: "Txpool counts, a capped list of pending transactions, and a gas-price histogram.",
        example: `{\n  "pending": 3,\n  "queued": 0,\n  "txs": [ { "hash": "0x…", "gasPrice": "1000000000", "state": "pending" } ],\n  "buckets": [ { "minGwei": 1, "maxGwei": 1, "count": 3, "gasTotal": 63000 } ]\n}`,
      },
    ],
  },
  {
    id: "mining",
    title: "Mining",
    description: "Scrypt difficulty, estimated hashrate and coinbase distribution.",
    endpoints: [
      {
        method: "GET",
        path: "/api/v1/mining/hashrate?sample=120",
        summary:
          "Estimated hashrate (difficulty ÷ mean block time) plus a per-block difficulty and block-time series over the sampled window.",
        example: `{\n  "hashrate": 17203,\n  "difficulty": "1032144",\n  "avgBlockTimeSec": 60.0,\n  "sampleBlocks": 120,\n  "series": [ { "timestamp": 1782205885, "height": 26347, "difficulty": 1032144, "blockTimeSec": 59 } ]\n}`,
      },
      {
        method: "GET",
        path: "/api/v1/mining/miners?window=200",
        summary:
          "Blocks per coinbase address over the last N blocks, with each miner's share of the window.",
      },
    ],
  },
  {
    id: "etherscan",
    title: "Etherscan-style API",
    description:
      "Read-only `/api?module=…&action=…` calls in the Etherscan/Blockscout format, kept for tools that used the retired scan.zerochill.com explorer. Lists are newest first, up to 100 rows per page (`page`, `offset`); `sort=asc` and block-range filters are refused rather than ignored. An empty list answers `status: '0'` with `result: []` and a 'No … found' message, as the retired explorer did. `eth_get_balance` at a block whose state the public node no longer keeps answers `status: '0'` with an explanation rather than an outage. Internal transactions, supply and price statistics, block rewards, GraphQL and API-based source verification are not provided.",
    endpoints: [
      {
        method: "GET",
        path: "/api?module=account&action=balance&address=0x…",
        summary:
          "Balance in wei. Also: `balancemulti` (up to 20 comma-separated addresses), `eth_get_balance`, `listaccounts`.",
        example: `{\n  "message": "OK",\n  "result": "3734673067283325069165442",\n  "status": "1"\n}`,
      },
      {
        method: "GET",
        path: "/api?module=account&action=txlist&address=0x…&page=1&offset=25",
        summary: "Transactions for an address. Also: `tokentx`, `tokenlist`, `tokenbalance`.",
      },
      {
        method: "GET",
        path: "/api?module=transaction&action=gettxinfo&txhash=0x…",
        summary: "Transaction with receipt and logs. Also: `gettxreceiptstatus`, `getstatus`.",
      },
      {
        method: "GET",
        path: "/api?module=block&action=eth_block_number",
        summary: "Latest block number as a JSON-RPC hex quantity.",
      },
      {
        method: "GET",
        path: "/api?module=contract&action=getsourcecode&address=0x…",
        summary: "Verified source and settings. Also: `getabi`.",
      },
      {
        method: "GET",
        path: "/api?module=token&action=getToken&contractaddress=0x…",
        summary: "Token details. Also: `getTokenHolders`.",
      },
      {
        method: "GET",
        path: "/api?module=logs&action=getLogs&fromBlock=73000&toBlock=73250&address=0x…",
        summary:
          "Event logs. Needs an address or a topic, at most 2,000 blocks per call, first 1,000 logs returned.",
      },
    ],
  },
];

export const WS_GROUPS: EndpointGroup[] = [
  {
    id: "rpc-connect",
    title: "Direct JSON-RPC",
    description:
      "This explorer is a thin layer over a go-ethereum node. Anything not exposed above can be read straight from the public RPC endpoint at https://node-zcu.honest.money using standard Ethereum JSON-RPC. Add the chain to any EVM wallet with chain ID 90031273.",
    endpoints: [
      {
        method: "RPC",
        path: `{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}`,
        summary: "Current block height as a hex quantity.",
      },
      {
        method: "RPC",
        path: `{"jsonrpc":"2.0","id":1,"method":"eth_getBalance","params":["0x…","latest"]}`,
        summary: "Account balance in wei.",
      },
      {
        method: "RPC",
        path: `{"jsonrpc":"2.0","id":1,"method":"eth_getLogs","params":[{"fromBlock":"0x0","toBlock":"latest","address":"0x…"}]}`,
        summary: "Contract event logs — the basis for token indexing.",
      },
      {
        method: "RPC",
        path: `{"jsonrpc":"2.0","id":1,"method":"eth_sendRawTransaction","params":["0x…"]}`,
        summary: "Broadcast a signed transaction.",
      },
    ],
  },
  {
    id: "rpc-namespaces",
    title: "Available namespaces",
    description:
      "The public node exposes eth, net, web3, debug, txpool and scrypt. `scrypt_*` covers the AuxPoW merged-mining surface used by miners.",
    endpoints: [
      {
        method: "RPC",
        path: `{"jsonrpc":"2.0","id":1,"method":"txpool_status","params":[]}`,
        summary: "Pending / queued counts straight from the node.",
      },
      {
        method: "RPC",
        path: `{"jsonrpc":"2.0","id":1,"method":"net_peerCount","params":[]}`,
        summary: "Connected peer count.",
      },
    ],
  },
];

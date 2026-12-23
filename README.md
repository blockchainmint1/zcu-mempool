<div align="center">

# ZCU mempool

### Zero Chill Units. Out in the open.

**Blocks, transactions, gas, tokens, and the chain behind them.**

[![Checks](https://github.com/blockchainmint1/zcu-mempool/actions/workflows/checks.yml/badge.svg)](https://github.com/blockchainmint1/zcu-mempool/actions/workflows/checks.yml)
[![ZCU mainnet](https://img.shields.io/badge/network-ZCU_mainnet-ef3340?style=flat-square)](https://mempool.zerochill.com)
[![EVM chain](https://img.shields.io/badge/EVM-chain_90031273-249db3?style=flat-square)](https://zerochill.com/build)
[![Honest Money Ecosystem](https://img.shields.io/badge/part_of-Honest_Money_Ecosystem-198754?style=flat-square)](https://honest.money)

**[Open the explorer](https://mempool.zerochill.com)** · **[Explore the API](https://mempool.zerochill.com/docs)** · **[Build on ZCU](https://zerochill.com/build)** · **[Honest Money](https://honest.money)**

</div>

---

## See the chain. Follow the money.

ZCU mempool is the block explorer for **Zero Chill Units**, an independent EVM chain powered by Scrypt proof of work and AuxPoW merged mining. It brings the TXC explorer family's familiar look to ZCU—without pretending the two chains work the same way.

Search an address, transaction, or block. Follow the latest activity. Inspect token transfers and published contract sources. See what is waiting in the transaction pool, and how the network is moving.

| Follow                                 | Inspect                                     | Understand                                    |
| :------------------------------------- | :------------------------------------------ | :-------------------------------------------- |
| Latest blocks and pending transactions | Addresses, balances, and indexed history    | Network difficulty and estimated hashrate     |
| Gas-price demand in the txpool         | ERC-20 / ERC-721 activity and token holders | Average, fastest, and slowest block intervals |
| Richlist and mining activity           | Verified contract sources and ABIs          | Gas usage, block size, and transaction charts |

> **Real chain data, honest limits.** Unavailable data is not presented as a healthy zero. Loaded feed values remain visible with an outage warning. Gas-price tiles represent sampled demand—not promises about the next block.

## One ecosystem. Three coins. A growing family of tools.

**HME—the Honest Money Ecosystem—is the umbrella for TXC, ISK, ZCU, and the wallets, explorers, apps, and services built around them.** This repository is one piece of that mission: make money and the infrastructure supporting it easier to inspect, understand, and use.

| Coin                       | Place in the family                                                          | Learn more                                             |
| :------------------------- | :--------------------------------------------------------------------------- | :----------------------------------------------------- |
| **TXC · TEXITcoin**        | The TEXITcoin blockchain and its Omni Layer 2 ecosystem                      | [TEXITcoin builder guide](https://texitcoin.org/build) |
| **ISK**                    | A fellow Honest Money Ecosystem coin                                         | [Honest Money Ecosystem](https://honest.money)         |
| **ZCU · Zero Chill Units** | An independent EVM chain with its own explorer, tokens, and contract tooling | [ZCU builder guide](https://zerochill.com/build)       |

The family includes **block explorers, wallet infrastructure, token tools, contract verification, and ecosystem services**. ZCU's explorer lives here; the repository also contains bundled TEXITcoin indexing and Electrum wallet services under [`infra/txc-stack`](infra/txc-stack/README.md).

Building a connected service? Read the **[current Honest Money API reference](https://honest.money/api)** before implementing sign-in, wallet links, mailing lists, calendar sharing, or other ecosystem connections. This explorer does not claim those integrations are already enabled.

## ZCU at a glance

| Property       | Value                                                                   |
| :------------- | :---------------------------------------------------------------------- |
| Network        | Zero Chill Units Mainnet                                                |
| Native coin    | **ZCU**, 18 decimals                                                    |
| Chain ID       | **90031273** · `0x55dc4a9`                                              |
| Consensus      | Scrypt PoW + AuxPoW merged mining                                       |
| Client family  | Geth v1.10.26 fork                                                      |
| Gas-price unit | **gwei**                                                                |
| Explorer       | [mempool.zerochill.com](https://mempool.zerochill.com)                  |
| Node RPC       | [node-zcu.honest.money](https://node-zcu.honest.money)                  |
| Node source    | [blockchainmint1/zcu-geth](https://github.com/blockchainmint1/zcu-geth) |

ZCU is **not a Bitcoin-style UTXO chain**, and its tokens are **not Omni assets**. TXC-specific fee rates, retarget rules, and projected-block assumptions are deliberately not copied into ZCU.

## Under the hood

```text
                         ZCU explorer
                       TanStack Start
                             |
                       /api/v1/* routes
                             |
              +--------------+--------------+
              |                             |
         ZCU node RPC                 History indexer API
       Live chain state                       |
       Balances & txpool                  PostgreSQL
                                              ^
                                              |
                                        Chain indexer
                                              |
                                         ZCU node RPC

       Contract verification -> isolated compiler service
```

- **Explorer:** React 19, TanStack Start / Router / Query, Tailwind CSS v4, and Recharts.
- **History:** Dedicated PostgreSQL indexer for canonical blocks, transactions, logs, address activity, tokens, and contract records.
- **Verification:** Solidity compilation runs outside the public read API in a resource-limited service.
- **Wallet infrastructure:** Independent TEXITcoin indexer and Electrum shim packages live alongside the ZCU stack.

Historical analytics prefer the indexer and fall back to bounded live-node samples when needed. A fallback sample is not a complete historical archive; available history depends on the deployed indexer and its progress.

## Run it locally

**Use a terminal on your development computer, not a live production server.** Install **Git**, **Bun 1.4.4**, and **Node.js 22** first. No `sudo -i` is needed for these commands.

### 1. Get the source and install dependencies

```bash
git clone https://github.com/blockchainmint1/zcu-mempool.git
cd zcu-mempool
bun install --frozen-lockfile
```

### 2. Start the explorer

From the same terminal, inside `zcu-mempool`:

```bash
bun run dev
```

Open the local address printed by the development server. Live explorer reads use the configured ZCU node; indexed history and contract verification additionally need a configured indexer.

Optional ZCU node settings, read by the server when each request is made:

| Setting          | Purpose                                                                                              |
| :--------------- | :--------------------------------------------------------------------------------------------------- |
| `ZCU_RPC_URL`    | ZCU node address; when unset or empty, the explorer uses its existing public fallback anonymously. |
| `ZCU_RPC_USER`   | Basic-auth username for the configured node.                                                        |
| `ZCU_RPC_PASS`   | Basic-auth password for the configured node.                                                        |
| `ZCU_CHAIN_ID`   | Expected chain ID, in decimal or hexadecimal; defaults to the verified ZCU mainnet ID `90031273`.  |

Set both `ZCU_RPC_USER` and `ZCU_RPC_PASS` to send HTTP Basic auth on every node request. If either is missing, no Authorization header is sent. Credentials are never sent to the public fallback. If the node reports a chain ID different from `ZCU_CHAIN_ID`, the chain-status request fails rather than presenting another network as ZCU.

<details>
<summary><strong>Run the full repository checks</strong></summary>

Stop the development server with **Ctrl+C**, or open a second terminal in the repository folder. Install the independent infrastructure packages before checking them:

```bash
for dir in infra/zcu-indexer/indexer infra/zcu-indexer/api infra/txc-stack/indexer infra/txc-stack/electrum-shim; do
  bun install --cwd "$dir" --frozen-lockfile
done

bun run test
bun run lint
bun run typecheck
bun run typecheck:infra
```

GitHub Actions runs regression tests, lint, and type checks on pushes and pull requests. Direct updates to `main` remain supported; the workflow does not impose pull-request approval barriers.

</details>

## Builder & operator library

| Guide                                                                       | What you will find                                                                           |
| :-------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------- |
| [Explorer API](https://mempool.zerochill.com/docs)                          | Public explorer endpoints and examples                                                       |
| [ZCU indexer setup & maintenance](infra/zcu-indexer/README.md)              | Server prerequisites, installation, history indexing, certificates, and backups              |
| [Private ZCU archive preparation](infra/zcu-archive/README.md)              | Verified genesis, pinned node build, authenticated peers, private RPC, and acceptance checks |
| [TEXITcoin wallet stack](infra/txc-stack/README.md)                         | Bundled node, indexing, and Electrum services                                                |
| [Electrum migration runbook](infra/txc-stack/ELECTRUM_MIGRATION_RUNBOOK.md) | Wallet-service migration guidance                                                            |
| [Audit remediation & operational status](infra/AUDIT_REMEDIATION.md)        | Safeguards implemented in code and remaining deployment work                                 |
| [TXC / ZCU comparison](infra/TXC_VISUAL_COMPARISON.md)                      | Visual alignment, deliberate chain differences, and verification notes                       |
| [ZCU node builder guide](https://zerochill.com/build)                       | Chain-specific node and builder information                                                  |
| [TEXITcoin builder guide](https://texitcoin.org/build)                      | TXC blockchain and Omni Layer 2 information                                                  |

## Security is part of the product

The code includes safeguards for **contiguous, parent-linked indexing**, **complete receipts**, **confirmed reorgs**, **bounded requests**, and **isolated compilation**. See the audit notes for details and limitations; these safeguards are not a claim of independent security certification.

> **Production release gate:** changes require third-party security review before publishing. Saving a Git commit does not publish the explorer or deploy the Docker services.

- Keep `.env` files, credentials, API tokens, private host details, and backups **out of Git** and public issues.
- Keep partner-service credentials server-side; never put them in browser code.
- Deploy an explicitly reviewed, pinned commit—not an automatically pulled moving branch.
- Back up before integrity migrations. Off-server disaster recovery is not complete until an approved destination, access permissions, and restore checks are configured.
- Use [the audit status document](infra/AUDIT_REMEDIATION.md) to distinguish source-level fixes from work still needed on running servers.

## Help improve honest money

Found a confusing screen, a reproducible bug, or a missing piece of chain information? [Open an issue](https://github.com/blockchainmint1/zcu-mempool/issues) with the page, what you expected, and what happened. Include a public transaction or block reference where useful—**never credentials or private member information**.

For code changes, preserve the chain-specific rules in [`AGENTS.md`](AGENTS.md), keep the checks runnable with Bun, and document anything that changes operator responsibilities.

---

<div align="center">

**ZCU mempool · Part of the [honest.money ecosystem](https://honest.money)**

[Terms](https://mempool.zerochill.com/terms) · [Privacy](https://mempool.zerochill.com/privacy) · [Manifesto](https://mempool.zerochill.com/manifesto)

**TXC · ISK · ZCU**

Honest money. Infrastructure you can inspect.

</div>

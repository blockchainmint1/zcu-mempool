import { createFileRoute, Link } from "@tanstack/react-router";
import { useZcuFeed } from "@/lib/zcu/feed";
import { ZCU_NETWORK } from "@/lib/zcu/network";
import {
  formatGwei,
  formatNumber,
  formatHashrate,
  formatDifficulty,
  timeAgo,
  formatGas,
} from "@/lib/zcu/format";
import { SearchBar } from "@/components/explorer/SearchBar";
import { StatTile } from "@/components/explorer/StatTile";
import { ConfirmedBlocksStrip } from "@/components/explorer/ConfirmedBlocksStrip";
import { MempoolBlocksViz } from "@/components/explorer/MempoolBlocksViz";
import { TxListRow } from "@/components/explorer/TxListRow";
import { BlockTimeChart } from "@/components/explorer/BlockTimeChart";
import { NetworkDifficultyChart } from "@/components/explorer/NetworkDifficultyChart";
import { Activity, Clock, Zap } from "lucide-react";

const TITLE = "ZCU Mempool — Live Zero Chill Units Block Explorer";
const DESC =
  "Live Zero Chill Units (ZCU) block explorer: blocks, transactions, txpool, gas prices, Scrypt merged-mining stats and accounts on chain 90031273.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const feed = useZcuFeed();
  const { chain, blocks, mempool } = feed;

  const latest = blocks[0];
  const oldest = blocks.at(-1);
  const avgBlockTime =
    blocks.length > 1 && latest && oldest
      ? (latest.timestamp - oldest.timestamp) / (blocks.length - 1)
      : null;
  const hashrate =
    latest && avgBlockTime && avgBlockTime > 0 ? Number(latest.difficulty) / avgBlockTime : null;

  const pendingTxs = (mempool?.txs ?? []).slice(0, 8);

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <section className="py-4 sm:py-6">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <span
            className={`size-2 rounded-full ${feed.status === "offline" ? "bg-destructive" : feed.status === "connecting" ? "bg-warning" : "bg-success animate-pulse-dot"}`}
          />
          <span>
            {feed.status === "offline"
              ? "Connection unavailable"
              : feed.status === "connecting"
                ? "Connecting…"
                : "Live · polling"}
          </span>
          {chain && (
            <span className="ml-2 text-foreground">tip {formatNumber(chain.tipHeight)}</span>
          )}
        </div>
        <h1 className="mt-2 font-display text-4xl sm:text-5xl font-bold">
          Zero Chill Units <span className="text-primary">mempool</span>
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {ZCU_NETWORK.networkName} · Scrypt merged mining · chain {ZCU_NETWORK.chainId}
        </p>
        <div className="mt-5">
          <SearchBar variant="hero" />
        </div>
      </section>

      {feed.status === "offline" && (
        <div role="status" className="border-l-4 border-primary bg-surface-2 px-4 py-3 text-sm">
          <p className="font-semibold text-foreground">ZCU chain connection unavailable</p>
          <p className="mt-1 text-muted-foreground">
            The explorer cannot reach the ZCU node right now. Automatically checking for recovery.
            {feed.lastTick > 0
              ? " Previously loaded values may be out of date."
              : " Live values are unavailable—not zero."}
          </p>
        </div>
      )}

      <NetworkDifficultyChart />
      <BlockTimeChart />

      <section className="grid min-w-0 lg:grid-cols-2 gap-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="flex items-center gap-2 font-display text-sm uppercase text-muted-foreground">
              <Zap className="size-4 text-primary" /> Mempool · gas prices
            </h2>
            <Link to="/mempool" className="text-[11px] text-muted-foreground hover:text-primary">
              {mempool ? `${formatNumber(mempool.pending)} pending →` : "View txpool →"}
            </Link>
          </div>
          <MempoolBlocksViz mempool={mempool} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="flex items-center gap-2 font-display text-sm uppercase text-muted-foreground">
              <Activity className="size-4 text-accent" /> Recent confirmed blocks
            </h2>
            <Link to="/blocks" className="text-[11px] text-muted-foreground hover:text-primary">
              View all →
            </Link>
          </div>
          <ConfirmedBlocksStrip
            blocks={blocks}
            emptyLabel={
              feed.status === "offline" ? "Block data is unavailable." : "Waiting for blocks…"
            }
          />
        </div>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatTile
          label="Tip height"
          value={chain ? formatNumber(chain.tipHeight) : "—"}
          hint={latest ? timeAgo(latest.timestamp) : undefined}
        />
        <StatTile
          label="Mempool size"
          value={mempool ? `${formatNumber(mempool.pending)} tx` : "—"}
          hint={mempool ? `${formatNumber(mempool.queued)} queued` : undefined}
        />
        <StatTile
          label="Gas price"
          value={chain ? formatGwei(chain.gasPriceWei) : "—"}
          hint="node suggestion"
        />
        <StatTile
          label="Difficulty"
          value={latest ? formatDifficulty(latest.difficulty) : "—"}
          hint="Scrypt · merged mining"
        />
        <StatTile
          label="Hashrate"
          value={hashrate ? formatHashrate(hashrate) : "—"}
          hint={
            avgBlockTime
              ? `${avgBlockTime.toFixed(1)}s · ${blocks.length} recent blocks · estimated`
              : undefined
          }
        />
      </section>

      <section className="grid lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 font-display text-sm uppercase text-muted-foreground">
            <Clock className="size-4 text-accent" /> Pending transactions
          </h2>
          {pendingTxs.length === 0 ? (
            <div className="rounded-md surface-2 border border-border px-4 py-8 text-sm text-muted-foreground text-center">
              {mempool ? "Nothing pending right now." : "Pending transaction data is unavailable."}
            </div>
          ) : (
            <div className="space-y-2">
              {pendingTxs.map((t) => (
                <TxListRow
                  key={t.hash}
                  tx={{
                    hash: t.hash,
                    blockNumber: null,
                    blockHash: null,
                    txIndex: null,
                    from: t.from,
                    to: t.to,
                    value: t.value,
                    gasPrice: t.gasPrice,
                    maxFeePerGas: null,
                    maxPriorityFeePerGas: null,
                    gas: t.gas,
                    gasUsed: null,
                    feeWei: null,
                    status: null,
                    nonce: t.nonce,
                    input: "0x",
                    methodId: null,
                    contractAddress: null,
                    timestamp: null,
                    logs: [],
                  }}
                />
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <h2 className="font-display text-sm uppercase tracking-widest text-muted-foreground">
            Chain at a glance
          </h2>
          <div className="rounded-md surface-2 border border-border divide-y divide-border font-mono text-xs">
            {[
              ["Network", ZCU_NETWORK.networkName],
              ["Chain ID", `${ZCU_NETWORK.chainId} (${ZCU_NETWORK.chainIdHex})`],
              ["Client", ZCU_NETWORK.client],
              ["Consensus", ZCU_NETWORK.consensus],
              ["Difficulty", latest ? formatDifficulty(latest.difficulty) : "—"],
              ["Gas limit", latest ? formatGas(latest.gasLimit) : "—"],
              ["Peers", chain ? String(chain.peerCount) : "—"],
              ["Syncing", chain ? (chain.syncing ? "yes" : "no") : "—"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 px-3 py-2 min-w-0">
                <span className="text-muted-foreground">{k}</span>
                <span className="text-foreground text-right break-all">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

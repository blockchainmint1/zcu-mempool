import { createFileRoute, Link } from "@tanstack/react-router";
import { ZCU_NETWORK } from "@/lib/zcu/network";

const TITLE = "About — ZCU Explorer";
const DESC =
  "What the Zero Chill Units explorer is, which node it reads from, and how the chain works: Scrypt PoW with AuxPoW merged mining on an EVM.";

export const Route = createFileRoute("/about")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AboutPage,
});

function AboutPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="font-display text-4xl mb-4">About this explorer</h1>
      <p className="text-muted-foreground leading-relaxed">
        A real-time block explorer for{" "}
        <a
          href="https://zerochill.com"
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          Zero Chill Units
        </a>{" "}
        — an EVM chain secured by Scrypt proof-of-work with AuxPoW merged mining. Live chain state
        comes from the node; historical activity comes from a dedicated indexer, with freshness and
        outage warnings when available.
      </p>

      <h2 className="font-display text-2xl mt-8 mb-3">Chain parameters</h2>
      <div className="rounded-md surface-2 border border-border divide-y divide-border font-mono text-xs">
        {[
          ["Network", ZCU_NETWORK.networkName],
          ["Ticker", ZCU_NETWORK.ticker],
          ["Chain ID", `${ZCU_NETWORK.chainId} (${ZCU_NETWORK.chainIdHex})`],
          ["Decimals", String(ZCU_NETWORK.decimals)],
          ["Consensus", ZCU_NETWORK.consensus],
          ["Client", ZCU_NETWORK.client],
          ["Genesis", ZCU_NETWORK.genesisHash],
          ["P2P port", String(ZCU_NETWORK.p2pPort)],
          ["Public RPC", "https://node-zcu.honest.money"],
        ].map(([k, v]) => (
          <div key={k} className="flex flex-col sm:flex-row sm:justify-between gap-1 px-3 py-2">
            <span className="text-muted-foreground">{k}</span>
            <span className="text-foreground break-all sm:text-right">{v}</span>
          </div>
        ))}
      </div>

      <h2 className="font-display text-2xl mt-8 mb-3">Where the data comes from</h2>
      <p className="text-muted-foreground leading-relaxed">
        This site talks to a go-ethereum node over JSON-RPC and re-serves the results through its
        own{" "}
        <Link to="/docs" className="text-primary hover:underline">
          public API
        </Link>
        . Balances and txpool state are live reads. Address history, token transfers, holder lists
        and historical block times are served by the dedicated indexer. Public reads use short
        caches; historical block pages can be cached longer.
      </p>

      <h2 className="font-display text-2xl mt-8 mb-3">History and verification</h2>
      <p className="text-muted-foreground leading-relaxed">
        Per-address history, token pages, holder lists, a ZCU richlist and source verification are
        available through the indexer. An Etherscan-style read API is documented on the API page.
        Internal transaction traces are not currently provided.
      </p>

      <h2 className="font-display text-2xl mt-8 mb-3">Run a node</h2>
      <p className="text-muted-foreground leading-relaxed">
        Full setup instructions, genesis file and peer list live at{" "}
        <a
          href={ZCU_NETWORK.buildDocs}
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          zerochill.com/build
        </a>
        . Source for the node client is at{" "}
        <a
          href={ZCU_NETWORK.sourceRepo}
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          the zcu-geth repository
        </a>
        .
      </p>
    </div>
  );
}

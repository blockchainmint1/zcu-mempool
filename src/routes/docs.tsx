import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Copy, Globe, Radio } from "lucide-react";
import { REST_GROUPS, WS_GROUPS, type EndpointGroup } from "@/lib/docs/api-spec";

export const Route = createFileRoute("/docs")({
  head: () => ({
    meta: [
      { title: "API Docs — ZCU Explorer" },
      {
        name: "description",
        content:
          "Public REST API and JSON-RPC access for the Zero Chill Units chain: blocks, transactions, accounts, txpool and mining stats.",
      },
      { property: "og:title", content: "ZCU Explorer — Public API" },
      {
        property: "og:description",
        content:
          "REST endpoints and raw JSON-RPC for chain tip, blocks, transactions, accounts, txpool and mining.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DocsPage,
});

function DocsPage() {
  const [tab, setTab] = useState<"rest" | "ws">("rest");
  const groups = tab === "rest" ? REST_GROUPS : WS_GROUPS;
  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="mb-6">
        <div className="text-[10px] uppercase tracking-widest text-muted-foreground">
          Developers
        </div>
        <h1 className="font-display text-3xl md:text-4xl font-semibold mt-1">
          Zero Chill Units API
        </h1>
        <p className="mt-2 text-sm text-muted-foreground max-w-3xl">
          Free, open, no API key required. This explorer reads a Zero Chill Units node over JSON-RPC
          and re-serves the results as plain JSON under{" "}
          <span className="font-mono text-foreground">/api/v1</span>, CORS-open so you can call it
          straight from a browser. Anything not covered here is available as raw Ethereum JSON-RPC
          at{" "}
          <a
            href="https://node-zcu.honest.money"
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            node-zcu.honest.money
          </a>
          . Please cache aggressively. Node setup and genesis live at{" "}
          <a
            href="https://zerochill.com/build"
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            zerochill.com/build
          </a>
          .
        </p>
        <div className="mt-4 inline-flex rounded-md border border-border surface-2 p-1 text-xs">
          <Button
            variant="ghost"
            onClick={() => setTab("rest")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm font-medium transition-colors ${
              tab === "rest"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Globe className="size-3.5" /> REST
          </Button>
          <Button
            variant="ghost"
            onClick={() => setTab("ws")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm font-medium transition-colors ${
              tab === "ws"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Radio className="size-3.5" /> JSON-RPC
          </Button>
        </div>
      </div>

      <div className="grid lg:grid-cols-[200px_1fr] gap-6">
        <nav className="space-y-1 text-xs lg:sticky lg:top-20 lg:self-start">
          {groups.map((g) => (
            <a
              key={g.id}
              href={`#${g.id}`}
              className="block px-2 py-1.5 rounded-sm text-muted-foreground hover:text-foreground hover:surface-2"
            >
              {g.title}
            </a>
          ))}
        </nav>
        <div className="space-y-8 min-w-0">
          {groups.map((g) => (
            <GroupBlock key={g.id} group={g} kind={tab} />
          ))}
        </div>
      </div>
    </div>
  );
}

function GroupBlock({ group, kind }: { group: EndpointGroup; kind: "rest" | "ws" }) {
  return (
    <section id={group.id} className="scroll-mt-20">
      <h2 className="font-display text-xl font-semibold">{group.title}</h2>
      <p className="text-sm text-muted-foreground mt-1">{group.description}</p>
      <div className="mt-4 space-y-3">
        {group.endpoints.map((e, i) => (
          <EndpointRow
            key={i}
            method={e.method}
            path={e.path}
            summary={e.summary}
            example={e.example}
            kind={kind}
          />
        ))}
      </div>
    </section>
  );
}

function EndpointRow({
  method,
  path,
  summary,
  example,
  kind,
}: {
  method: "GET" | "POST" | "RPC";
  path: string;
  summary: string;
  example?: string;
  kind: "rest" | "ws";
}) {
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const fullUrl = kind === "rest" ? `${origin}${path}` : path;
  const curl =
    kind === "rest"
      ? `curl -s ${method === "POST" ? "-X POST -H 'Content-Type: application/json' --data '{}' " : ""}'${fullUrl.replace(/:(\w+)/g, "<$1>")}'`
      : `curl -s -X POST -H 'Content-Type: application/json' --data '${path}' 'https://node-zcu.honest.money'`;
  return (
    <div className="surface-2 border border-border rounded-md overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-border">
        <span
          className={`font-mono text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded-sm ${
            method === "GET" ? "bg-success/20 text-success" : "bg-accent/20 text-accent"
          }`}
        >
          {method}
        </span>
        <code className="font-mono text-xs flex-1 break-all">{fullUrl}</code>
        <Button
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(curl);
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
          className="text-[11px] inline-flex items-center gap-1 px-2 py-0.5 rounded-sm border border-border hover:border-primary"
          title="Copy curl"
        >
          <Copy className="size-3" /> {copied ? "copied" : "copy"}
        </Button>
      </div>
      <div className="px-3 py-2 text-sm text-muted-foreground">{summary}</div>
      {example && (
        <pre className="px-3 py-2 bg-background/40 border-t border-border text-[11px] font-mono overflow-x-auto whitespace-pre">
          {example}
        </pre>
      )}
    </div>
  );
}

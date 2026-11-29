import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { SearchBar } from "@/components/explorer/SearchBar";
import { Button } from "@/components/ui/button";
import { HistoryStatusWarning } from "@/components/explorer/HistoryStatusWarning";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Off the chain</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The block, transaction, or address you're looking for doesn't exist on the Zero Chill
          Units chain.
        </p>
        <div className="mt-6 flex gap-2 justify-center">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const message = error instanceof Error ? error.message : "Unknown error";
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-xl font-semibold tracking-tight text-foreground">
          Couldn't fetch from the chain
        </h1>
        <p className="mt-2 text-sm text-muted-foreground font-mono break-all">
          {import.meta.env.DEV ? message : "Something went wrong. Please try again."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Retry
          </Button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground hover:bg-surface-2"
          >
            Dashboard
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "ZCU Explorer — Zero Chill Units Block Explorer" },
      {
        name: "description",
        content:
          "Real-time Zero Chill Units (ZCU) block explorer: blocks, transactions, accounts, txpool and Scrypt merged-mining stats.",
      },
      { name: "author", content: "Zero Chill Units" },
      { property: "og:title", content: "ZCU Explorer — Zero Chill Units Block Explorer" },
      {
        property: "og:description",
        content:
          "Real-time Zero Chill Units (ZCU) block explorer: blocks, transactions, accounts, txpool and Scrypt merged-mining stats.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "ZCU Explorer — Zero Chill Units Block Explorer" },
      {
        name: "twitter:description",
        content:
          "Real-time Zero Chill Units (ZCU) block explorer: blocks, transactions, accounts, txpool and Scrypt merged-mining stats.",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function Header() {
  return (
    <header className="border-b border-border surface/80 backdrop-blur sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link to="/" className="flex items-center gap-2 flex-shrink-0">
          <div className="size-7 rounded-sm bg-primary flex items-center justify-center font-display font-bold text-primary-foreground shadow-glow-red">
            Z
          </div>
          <div className="font-display text-sm sm:text-base">
            ZCU<span className="text-primary">.</span>EXPLORER
          </div>
        </Link>
        <nav
          aria-label="Main navigation"
          className="order-3 lg:order-none w-full lg:w-auto flex items-center gap-1 overflow-x-auto text-xs lg:text-sm font-medium"
        >
          {[
            { to: "/", label: "Dashboard" },
            { to: "/mempool", label: "Txpool" },
            { to: "/blocks", label: "Blocks" },
            { to: "/mining", label: "Mining" },
            { to: "/richlist", label: "Richlist" },
            { to: "/tokens", label: "Tokens" },
            { to: "/graphs", label: "Graphs" },
            { to: "/docs", label: "API" },
            { to: "/about", label: "About" },
          ].map((l) => (
            <Link
              key={l.to}
              to={l.to}
              activeOptions={{ exact: l.to === "/" }}
              className="shrink-0 px-2 lg:px-3 py-1.5 rounded-sm text-muted-foreground hover:text-foreground hover:surface-2 transition-colors"
              activeProps={{
                className: "shrink-0 px-2 lg:px-3 py-1.5 rounded-sm text-foreground bg-surface-2",
              }}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 flex-1 flex justify-end items-center gap-2">
          <SearchBar variant="header" />
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border mt-16 surface/50">
      <div className="max-w-7xl mx-auto px-4 py-8 grid grid-cols-2 md:grid-cols-4 gap-6 text-sm">
        <div>
          <div className="font-display tracking-wide mb-2">ZCU.EXPLORER</div>
          <div className="text-xs text-muted-foreground">
            Live blocks, transactions, tokens and accounts on the Zero Chill Units chain.
          </div>
        </div>
        <div>
          <div className="font-display text-xs uppercase mb-2 text-muted-foreground">Explore</div>
          <ul className="space-y-1">
            <li>
              <Link to="/" className="hover:text-primary">
                Dashboard
              </Link>
            </li>
            <li>
              <Link to="/mempool" className="hover:text-primary">
                Txpool
              </Link>
            </li>
            <li>
              <Link to="/blocks" className="hover:text-primary">
                Blocks
              </Link>
            </li>
            <li>
              <Link to="/mining" className="hover:text-primary">
                Mining
              </Link>
            </li>
            <li>
              <Link to="/richlist" className="hover:text-primary">
                Richlist
              </Link>
            </li>
            <li>
              <Link to="/tokens" className="hover:text-primary">
                Tokens
              </Link>
            </li>
            <li>
              <Link to="/verify" search={{ address: "" }} className="hover:text-primary">
                Verify contract
              </Link>
            </li>
            <li>
              <Link to="/graphs" className="hover:text-primary">
                Graphs
              </Link>
            </li>
            <li>
              <Link to="/docs" className="hover:text-primary">
                API
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <div className="font-display text-xs uppercase mb-2 text-muted-foreground">Ecosystem</div>
          <ul className="space-y-1">
            <li>
              <a
                href="https://honest.money"
                className="hover:text-primary"
                target="_blank"
                rel="noreferrer"
              >
                Part of the honest.money ecosystem
              </a>
            </li>
            <li>
              <a
                href="https://zerochill.com/build"
                className="hover:text-primary"
                target="_blank"
                rel="noreferrer"
              >
                Run a node (zerochill.com/build)
              </a>
            </li>
            <li>
              <Link to="/manifesto" className="hover:text-primary">
                Manifesto
              </Link>
            </li>
            <li>
              <Link to="/terms" className="hover:text-primary">
                Terms
              </Link>
            </li>
            <li>
              <Link to="/privacy" className="hover:text-primary">
                Privacy
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <div className="font-display text-xs uppercase mb-2 text-muted-foreground">Network</div>
          <ul className="space-y-1 font-mono text-xs">
            <li>
              Chain ID: <span className="text-foreground">90031273</span>
            </li>
            <li>
              Block time: <span className="text-foreground">variable</span>
            </li>
            <li>
              Consensus: <span className="text-foreground">Scrypt + AuxPoW</span>
            </li>
            <li>
              RPC: <span className="text-foreground">node-zcu.honest.money</span>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border py-3 text-center text-[11px] text-muted-foreground">
        Zero Chill Units · Part of the{" "}
        <a
          href="https://honest.money"
          target="_blank"
          rel="noreferrer"
          className="hover:text-primary underline"
        >
          honest.money
        </a>{" "}
        ecosystem.
      </div>
    </footer>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1">
          <HistoryStatusWarning />
          <Outlet />
        </main>
        <Footer />
      </div>
    </QueryClientProvider>
  );
}

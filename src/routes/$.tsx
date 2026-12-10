import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { legacyScanTarget } from "@/lib/scan-compat/paths";
import { SearchBar } from "@/components/explorer/SearchBar";

export const Route = createFileRoute("/$")({
  // Links from the retired scan.zerochill.com explorer open the matching page here.
  beforeLoad: ({ location }) => {
    const target = legacyScanTarget(location.pathname);
    // A real 404, so unmapped old links are not reported as healthy pages.
    if (!target) throw notFound();
    switch (target.to) {
      case "/address/$addr":
        throw redirect({ to: target.to, params: { addr: target.addr }, statusCode: 301 });
      case "/token/$addr":
        throw redirect({ to: target.to, params: { addr: target.addr }, statusCode: 301 });
      case "/tx/$txid":
        throw redirect({ to: target.to, params: { txid: target.txid }, statusCode: 301 });
      case "/block/$hash":
        throw redirect({ to: target.to, params: { hash: target.hash }, statusCode: 301 });
      case "/verify":
        throw redirect({ to: target.to, search: { address: "" }, statusCode: 301 });
      default:
        throw redirect({ to: target.to, statusCode: 301 });
    }
  },
  head: () => ({
    meta: [
      { title: "Page Not Found — ZCU Explorer" },
      {
        name: "description",
        content:
          "This ZCU Explorer page could not be found. Browse Zero Chill Units blocks, transactions and addresses.",
      },
      { property: "og:title", content: "Page Not Found — ZCU Explorer" },
      {
        property: "og:description",
        content: "Browse the Zero Chill Units chain from the ZCU Explorer dashboard.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CatchAll,
  notFoundComponent: CatchAll,
});

function CatchAll() {
  return (
    <div className="max-w-2xl mx-auto px-4 py-16 text-center">
      <h1 className="font-display text-5xl text-primary">404</h1>
      <h2 className="font-display text-xl mt-2">Not on the chain</h2>
      <p className="text-sm text-muted-foreground mt-2">
        That URL doesn't match a known route. Search for a block, transaction, or address instead.
      </p>
      <div className="mt-6">
        <SearchBar variant="hero" autoFocus />
      </div>
      <div className="mt-4">
        <Link to="/" className="text-sm text-accent hover:underline">
          ← back to the dashboard
        </Link>
      </div>
    </div>
  );
}

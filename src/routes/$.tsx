import { createFileRoute, Link } from "@tanstack/react-router";
import { SearchBar } from "@/components/explorer/SearchBar";

export const Route = createFileRoute("/$")({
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

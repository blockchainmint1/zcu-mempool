import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { zcu } from "@/lib/zcu/api";
import { formatZcu } from "@/lib/zcu/format";
import { DEFAULT_BALANCE_WINDOW, type BalanceWindow } from "@/lib/zcu/balance-history";

export function BalanceHistoryChart({ address }: { address: string }) {
  const [window, setWindow] = useState<BalanceWindow>(DEFAULT_BALANCE_WINDOW);
  const gradient = useId().replace(/:/g, "");
  const query = useQuery({
    queryKey: ["zcu", "balance-history", address, window],
    queryFn: () => zcu.indexedBalanceHistory(address, window),
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const history = query.data?.history ?? [];
  const series = history.map((point) => ({ ...point, zcu: Number(BigInt(point.balance)) / 1e18 }));
  const first = history[0];
  const last = history.at(-1);
  const indexed = query.data?.source === "indexer";
  const date = (timestamp: number) =>
    new Date(timestamp * 1000).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <section
      aria-label="Balance history"
      className="min-w-0 rounded-md surface-2 border border-border overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-3 border-b border-border">
        <div>
          <h2 className="font-display text-sm uppercase tracking-widest">Balance history</h2>
          <p className="font-mono text-[10px] text-muted-foreground mt-1">
            {indexed ? "ZCU · indexed closing balances" : "ZCU · recent account balances"}
          </p>
        </div>
        <div className="inline-flex rounded-sm border border-border bg-surface p-0.5">
          {(["recent-blocks", "7d", "30d", "all"] as const).map((value) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={window === value ? "default" : "ghost"}
              aria-pressed={window === value}
              onClick={() => setWindow(value)}
              className="h-7 rounded-sm px-3 font-mono text-[11px]"
            >
              {value === "recent-blocks" ? "Recent" : value === "all" ? "All" : value.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>
      {query.data && !indexed && window !== "recent-blocks" && (
        <p role="status" className="px-4 py-2 text-xs text-warning">
          Long-term history is not available yet · showing recent blocks instead.
        </p>
      )}
      {indexed && query.data?.coverage && (
        <p role="status" className="px-4 py-2 text-xs text-muted-foreground">
          Indexed from genesis through block {query.data.coverage.throughBlock.toLocaleString()}
          {query.data.coverage.lagBlocks > 0
            ? ` · replay is ${query.data.coverage.lagBlocks.toLocaleString()} blocks behind the chain index`
            : " · caught up to the chain index"}
          .
        </p>
      )}
      {query.isError && query.data && (
        <p role="status" className="px-4 py-2 text-xs text-warning">
          Connection unavailable · showing last-known balances.
        </p>
      )}
      {!query.data && (
        <div
          role="status"
          className="h-64 flex items-center justify-center px-4 text-sm text-muted-foreground"
        >
          {query.isPending
            ? "Loading balance history…"
            : "Balance history is temporarily unavailable."}
        </div>
      )}
      {query.data && (
        <div className="h-64 w-full px-2 pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-primary)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--color-primary)" stopOpacity={0.04} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timestamp"
                type="number"
                domain={["dataMin", "dataMax"]}
                minTickGap={50}
                tickFormatter={(timestamp: number) =>
                  indexed
                    ? new Date(timestamp * 1000).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })
                    : new Date(timestamp * 1000).toLocaleTimeString(undefined, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                }
                stroke="var(--color-muted-foreground)"
                fontSize={10}
              />
              <YAxis
                domain={["auto", "auto"]}
                width={62}
                stroke="var(--color-muted-foreground)"
                fontSize={10}
                tickFormatter={(value: number) =>
                  Intl.NumberFormat(undefined, {
                    notation: "compact",
                    maximumFractionDigits: 1,
                  }).format(value)
                }
              />
              <Tooltip
                content={({ active, payload }) => {
                  const point = payload?.[0]?.payload as (typeof series)[number] | undefined;
                  return active && point ? (
                    <div className="rounded-md border border-border bg-popover p-3 text-xs font-mono text-popover-foreground space-y-1">
                      <p className="text-muted-foreground">{date(point.timestamp)}</p>
                      <p>{formatZcu(point.balance, " ZCU", 8)}</p>
                      <p className="text-muted-foreground">
                        Block {point.blockNumber.toLocaleString()}
                      </p>
                    </div>
                  ) : null;
                }}
              />
              <Area
                type={indexed ? "stepAfter" : "linear"}
                dataKey="zcu"
                stroke="var(--color-primary)"
                strokeWidth={2}
                fill={`url(#${gradient})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="px-4 py-3 border-t border-border text-[10px] font-mono text-muted-foreground space-y-1">
        {first && last && (
          <p>
            {date(first.timestamp)} — {date(last.timestamp)} · {history.length} balances sampled
            {query.data?.missingSamples
              ? ` · ${query.data.missingSamples} samples unavailable`
              : ""}
          </p>
        )}
        <p>
          {indexed
            ? "Exact block-closing balances include rewards, fees and internal transfers · time buckets carry forward the last recorded balance."
            : "Live-node sample includes mining rewards and fees · recent blocks only, not full account history."}
        </p>
      </div>
    </section>
  );
}

import { useQuery } from "@tanstack/react-query";
import { zcu } from "@/lib/zcu/api";

/** History outages never masquerade as a live-node failure or a healthy empty index. */
export function HistoryStatusWarning() {
  const query = useQuery({
    queryKey: ["history-checkpoint"],
    queryFn: zcu.historyStatus,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
  if (query.isPending) return null;
  const data = query.data;
  if (!query.isError && data?.available && data.lagBlocks === 0) return null;
  return (
    <div className="max-w-7xl mx-auto px-4 pt-4">
      <div
        role="status"
        className="border-l-4 border-warning bg-surface-2 px-4 py-3 text-xs text-muted-foreground"
      >
        <p className="font-semibold text-foreground">
          {query.isError || !data?.available
            ? "History freshness could not be confirmed"
            : data.lagBlocks === null
              ? "History freshness could not be confirmed"
              : "History index is behind the live chain"}
        </p>
        {data?.available && (
          <p className="mt-1">
            Indexed through block {data.lastIndexedBlock?.toLocaleString()}.
            {data.lagBlocks !== null && ` ${data.lagBlocks.toLocaleString()} blocks behind.`}
            {data.updatedAt && ` Last checkpoint: ${new Date(data.updatedAt).toLocaleString()}.`}
            {query.isError && " Status is last-known and may be out of date."}
          </p>
        )}
        <p className="mt-1">
          Address history, tokens and holder lists may be incomplete. Live node data is checked
          separately.
        </p>
      </div>
    </div>
  );
}

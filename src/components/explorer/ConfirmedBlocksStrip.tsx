import { Link } from "@tanstack/react-router";
import { timeAgo, formatGwei, gasColorVar, weiToGwei, formatZcu } from "@/lib/zcu/format";
import type { ZcuBlock } from "@/lib/zcu/types";
import { BlockTile } from "./BlockTile";
import { hasPositiveBaseFee } from "@/lib/zcu/analytics-state";

export function ConfirmedBlocksStrip({
  blocks,
  emptyLabel = "Waiting for blocks…",
}: {
  blocks: ZcuBlock[];
  emptyLabel?: string;
}) {
  if (!blocks.length) {
    return (
      <div className="min-h-40 flex items-center justify-center rounded-md bg-surface-2 border border-border px-4 py-8 text-sm text-muted-foreground text-center">
        {emptyLabel}
      </div>
    );
  }
  const items = [...blocks].sort((a, b) => b.number - a.number).slice(0, 6);
  return (
    <div className="flex items-end gap-3 overflow-x-auto py-1 pb-2">
      {items.map((block) => {
        const utilization = block.gasLimit > 0 ? (block.gasUsed / block.gasLimit) * 100 : 0;
        const positiveFee = hasPositiveBaseFee(block.baseFeePerGas);
        const color = gasColorVar(
          positiveFee && block.baseFeePerGas !== null
            ? weiToGwei(block.baseFeePerGas)
            : utilization / 10,
        );
        return (
          <Link
            key={block.hash}
            to="/block/$hash"
            params={{ hash: block.hash }}
            aria-label={`Block ${block.number.toLocaleString()}`}
            className="group shrink-0 flex flex-col items-center rounded-md focus-visible:outline-none"
          >
            <BlockTile color={color}>
              <div className="font-display text-xl font-semibold leading-none">
                {block.number.toLocaleString()}
              </div>
              <div className="mt-1 text-[10px] uppercase opacity-80">height</div>
              <div className="mt-2 text-[10px] font-semibold">
                {positiveFee && block.baseFeePerGas !== null
                  ? formatGwei(block.baseFeePerGas)
                  : `${utilization.toFixed(0)}% gas used`}
              </div>
              {block.feesWei && block.feesWei !== "0" && (
                <div className="mt-2 text-[10px]">{formatZcu(block.feesWei, " ZCU", 4)}</div>
              )}
              <div className="mt-1 text-[10px] opacity-80">
                {block.txCount} tx · {Math.round(block.size / 1024)} kB
              </div>
            </BlockTile>
            <div
              className="mt-2 max-w-32 truncate font-mono text-[10px] text-muted-foreground group-hover:text-primary"
              title={new Date(block.timestamp * 1000).toLocaleString()}
            >
              {timeAgo(block.timestamp)}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

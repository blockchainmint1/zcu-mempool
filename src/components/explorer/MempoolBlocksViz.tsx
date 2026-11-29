import { gasColorVar, formatGas } from "@/lib/zcu/format";
import { occupiedGasBands } from "@/lib/zcu/mempool-display";
import type { ZcuMempool } from "@/lib/zcu/types";
import { BlockTile } from "./BlockTile";

export function MempoolBlocksViz({ mempool }: { mempool: ZcuMempool | null }) {
  const bands = mempool ? occupiedGasBands(mempool) : [];
  if (!mempool || bands.length === 0) {
    return (
      <div className="min-h-40 flex items-center justify-center rounded-md bg-surface-2 border border-border px-4 py-8 text-sm text-muted-foreground text-center">
        {!mempool
          ? "Txpool data is unavailable."
          : mempool.pending + mempool.queued > 0
            ? "Gas-price details are unavailable for the current pool."
            : "Txpool is empty — nothing is waiting to be mined."}
      </div>
    );
  }
  const sampled = bands.reduce((sum, band) => sum + band.count, 0);
  return (
    <div>
      <div
        className="flex items-end gap-3 overflow-x-auto py-1 pb-2"
        aria-label="Occupied gas-price bands"
      >
        {bands.map((band) => {
          const fmt = (value: number) => Number(value.toFixed(3)).toLocaleString();
          const range =
            band.maxGwei == null
              ? `${fmt(band.minGwei)}+`
              : `${fmt(band.minGwei)}–${fmt(band.maxGwei)}`;
          return (
            <div key={band.minGwei} className="flex shrink-0 flex-col items-center">
              <BlockTile color={gasColorVar(band.minGwei)} fill={band.share}>
                <div className="font-display text-xl font-semibold leading-none">{range}</div>
                <div className="mt-1 text-[10px] uppercase">gwei</div>
                <div className="mt-3 font-mono text-xs">{band.count.toLocaleString()} tx</div>
                <div className="mt-1 text-[10px] opacity-80">{formatGas(band.gasTotal)} gas</div>
              </BlockTile>
              <div className="mt-2 font-mono text-[10px] text-muted-foreground">
                {band.share.toFixed(0)}% of sample
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-1 font-mono text-[10px] text-muted-foreground">
        {sampled.toLocaleString()} {sampled === 1 ? "transaction" : "transactions"} sampled ·
        gas-price bands
      </p>
    </div>
  );
}

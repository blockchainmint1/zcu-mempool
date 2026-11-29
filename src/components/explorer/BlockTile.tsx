import type { CSSProperties, ReactNode } from "react";

/** Shared TXC-family tile; callers supply real chain metrics, not block predictions. */
export function BlockTile({
  color,
  fill = 100,
  children,
}: {
  color: string;
  fill?: number;
  children: ReactNode;
}) {
  const style = {
    "--tile-color": color,
    "--tile-fill": `${Math.max(0, Math.min(100, fill))}%`,
  } as CSSProperties;
  return (
    <div className="explorer-block-tile" style={style}>
      <div className="explorer-block-fill" />
      <div className="relative flex h-full flex-col items-center justify-center px-2 text-center text-primary-foreground">
        {children}
      </div>
    </div>
  );
}

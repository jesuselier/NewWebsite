import type { CSSProperties, ReactNode } from "react";
import { tau, usd } from "@/lib/hub/burns";

/** A compact TAO amount for a tile: 1.84M, 395.8K, 950. */
export function compactTao(x: number): string {
  if (x >= 1e6) return `${tau(x / 1e6, 2)}M`;
  if (x >= 1e4) return `${tau(x / 1e3, 1)}K`;
  return tau(x, 0);
}

/** Compact dollars for a tile's line: $63.72M, $412.5K, $7,274. */
export function compactUsd(x: number): string {
  if (x >= 1e6) return `$${tau(x / 1e6, 2)}M`;
  if (x >= 1e5) return `$${tau(x / 1e3, 1)}K`;
  return usd(x);
}

/**
 * One stat tile in the hub's markup (stat-tiles.css): a muted label over one big value, its unit smaller, and an
 * optional muted chip (a share) and muted line under it. `usd` marks a line that holds dollars: empty until the browser has TAO's price, its
 * height kept, and hidden without JavaScript (burns.css). `dot` is the colour key of a bar the tile names. Inside a
 * `dl.tiles`. No hooks.
 */
export function Tile({ k, v, u, chip, s, usd, dot }: { k: string; v: ReactNode; u?: string; chip?: string; s?: ReactNode; usd?: boolean; dot?: string }) {
  return (
    <div className="tile">
      <dt className="tile-k">
        {dot ? <span className="tile-dot bs-dot" style={{ "--k": dot } as CSSProperties} aria-hidden="true" /> : null}
        {k}
      </dt>
      <dd className="tile-v">
        <span className="tile-n">{v}</span>
        {u ? <span className="tile-u">{u}</span> : null}
        {chip ? <span className="tile-d">{chip}</span> : null}
        {s !== undefined ? <span className={usd ? "tile-s bs-usd" : "tile-s"}>{s}</span> : null}
      </dd>
    </div>
  );
}

import type { ReactNode } from "react";

/**
 * A small chip beside a tile's value: up and long are the long side's teal, down and short the short side's coral, flat
 * muted. Sign and colour only (no triangle). Never gold.
 */
export type StatDelta = {
  text: string;
  dir: "up" | "down" | "flat" | "long" | "short";
  /** The chip's window after the number ("24H"): on the narrowest phones always on its own line in the chip, so a chip
   * that updates live keeps its height (stat-tiles.css .tile-du). */
  unit?: string;
  /**
   * For a chip that updates live: the widest text it takes in normal running, its digits as 0s ("+00.00%"). The number
   * keeps that width (an invisible copy under it, stat-tiles.css .tile-dn), so a live change from -1.69% to +22.95%
   * never makes the chip wider, wraps it or moves it under the value: the tile and every panel below keep their place.
   */
  room?: string;
};

/** A value's colour: a side (long teal, short coral) or a direction (up teal, down coral). */
export type StatTone = "long" | "short" | "up" | "down";

export type StatTile = {
  /** A small muted label, at most 4 words, no colon: "BTC price", "Nearest shorts", "Top 5 share". */
  label: string;
  /**
   * The one big value, real text computed from the panel's data (never hardcoded). null or undefined: the hub's
   * muted "n/a" (the data is missing), never a dash.
   */
  value: ReactNode | null | undefined;
  /** Optional chip after the value, e.g. { text: "+18%", dir: "up" }. */
  delta?: StatDelta;
  /** A side's colour dot before the label: the chart's key for that side (its marks use the same colour). */
  dot?: "long" | "short";
  /** The value in a side's or a direction's colour (a signed amount, a side's share). */
  tone?: StatTone;
  /** A short muted second line under the value, at most 6 words ("$52 IPO price to $210.00"). */
  sub?: string;
};

/**
 * A row of stat tiles under a panel's header (whaletrades style): a small muted label over one big bold number, with
 * an optional coloured chip, and an optional muted second line (`sub`). Three to a row at every width (compact on
 * phones). A description list (label = term, value = description), real text only. No hooks: usable from the server sections and from the client charts.
 */
export default function StatTiles({ items }: { items: StatTile[] }) {
  if (!items.length) return null;
  return (
    <dl className="tiles" data-n={items.length}>
      {items.map((it) => (
        <div className="tile" key={it.label}>
          <dt className="tile-k">
            {it.dot ? <span className={`tile-dot k-${it.dot}`} aria-hidden="true" /> : null}
            {it.label}
          </dt>
          <dd className={it.tone ? `tile-v tone-${it.tone}` : "tile-v"}>
            {it.value === null || it.value === undefined ? <span className="tile-na">n/a</span> : <span className="tile-n">{it.value}</span>}
            {it.delta ? (
              <span className={`tile-d ${it.delta.dir}`}>
                {it.delta.room ? (
                  <span className="tile-dn">
                    <span>{it.delta.text}</span>
                    <span className="tile-dg" aria-hidden="true">
                      {it.delta.room}
                    </span>
                  </span>
                ) : (
                  it.delta.text
                )}
                {it.delta.unit ? <span className="tile-du"> {it.delta.unit}</span> : null}
              </span>
            ) : null}
            {it.sub ? <span className="tile-s">{it.sub}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A smaller unit or qualifier inside a tile's value, in muted text: "4,720 <TileUnit>TAO</TileUnit>". */
export function TileUnit({ children }: { children: ReactNode }) {
  return <span className="tile-u">{children}</span>;
}

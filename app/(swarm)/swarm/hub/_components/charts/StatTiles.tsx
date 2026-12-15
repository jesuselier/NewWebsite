import type { CSSProperties, ReactNode } from "react";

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
  /**
   * For a value that updates live (a Top mover's name, TAO's price): every text it can take until the next refresh
   * ("SN000", "$000.00", the names a Top mover can show). The value keeps the widest one's width (invisible copies in
   * the same grid cell, stat-tiles.css .tile-nr), so a live change never widens it or moves its chip; below a 600 px
   * panel body the chip of such a tile always takes its own line (Dec 14, 2026: the Top mover's chip went under a
   * four letter name and beside a three letter one, moving every panel below by 23 px on a phone).
   */
  room?: string[];
  /** Optional chip after the value, e.g. { text: "+18%", dir: "up" }. */
  delta?: StatDelta;
  /** A side's colour dot before the label: the chart's key for that side (its marks use the same colour). */
  dot?: "long" | "short";
  /** The value in a side's or a direction's colour (a signed amount, a side's share). */
  tone?: StatTone;
  /** A short muted second line under the value, at most 6 words ("$52 IPO price to $210.00"); text, or text with its
   * phone form (Supply and halving's subs, charts/SupplyLive.tsx). */
  sub?: ReactNode;
  /** A shorter label for phones (a panel body under 440 px), at most 2 words: "From record" for "From record close".
   * Screen readers always get the full label. */
  short?: string;
  /** Muted text at the right end of the label's row, a date or a time ("Dec 14": the day a reading is for). */
  aside?: string;
  /**
   * A split tile: two to four small values side by side, each under its own short key ("1D ago", "1W ago", "1M ago";
   * `short`, "1D", on the narrowest phones), where one tile holds several readings of one measure. `label` is then for
   * screen readers only, each value is read with its key, and `value` is not used. A value may take a direction's
   * colour (`tone`) and carry its own muted second line (`sub`, "$26.1M": a τ amount's dollars); the tile's `sub` spans
   * every column.
   */
  cols?: { key: string; short?: string; value: ReactNode; tone?: StatTone; sub?: string }[];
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
        <div className={it.cols ? "tile tile-split" : "tile"} key={it.label} style={it.cols ? ({ "--cols": it.cols.length } as CSSProperties) : undefined}>
          <dt className="tile-k">
            {it.dot ? <span className={`tile-dot k-${it.dot}`} aria-hidden="true" /> : null}
            {it.cols ? (
              <>
                <span className="sr-only">{it.label}</span>
                <span className="tile-ck" aria-hidden="true">
                  {it.cols.map((c) =>
                    c.short ? (
                      <span key={c.key}>
                        <span className="tile-cl">{c.key}</span>
                        <span className="tile-cs">{c.short}</span>
                      </span>
                    ) : (
                      <span key={c.key}>{c.key}</span>
                    ),
                  )}
                </span>
              </>
            ) : it.short ? (
              <>
                <span className="tile-kl">{it.label}</span>
                <span className="tile-ks" aria-hidden="true">
                  {it.short}
                </span>
              </>
            ) : (
              it.label
            )}
            {it.aside ? <span className="tile-a">{it.aside}</span> : null}
          </dt>
          <dd className={it.tone ? `tile-v tone-${it.tone}` : "tile-v"}>
            {it.cols ? (
              <span className="tile-cv">
                {it.cols.map((c) => (
                  <span key={c.key} className={c.tone ? `tone-${c.tone}` : undefined}>
                    <span className="sr-only">{c.key} </span>
                    {c.value === null || c.value === undefined ? <span className="tile-na">n/a</span> : <span className="tile-n">{c.value}</span>}
                    {c.sub ? <span className="tile-cu">{c.sub}</span> : null}
                  </span>
                ))}
              </span>
            ) : it.value === null || it.value === undefined ? (
              <span className="tile-na">n/a</span>
            ) : it.room ? (
              <span className="tile-n tile-nr">
                <span>{it.value}</span>
                {it.room.map((r) => (
                  <span className="tile-dg" aria-hidden="true" key={r}>
                    {r}
                  </span>
                ))}
              </span>
            ) : (
              <span className="tile-n">{it.value}</span>
            )}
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

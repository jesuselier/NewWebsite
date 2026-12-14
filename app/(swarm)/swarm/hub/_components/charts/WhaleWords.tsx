import { Fragment } from "react";
import type { Tile, Words } from "@/lib/hub/charts/tiles";
import StatTiles, { TileUnit } from "./StatTiles";

/**
 * A line from a whale chart's pure layout (lib/hub/charts/*.ts `Words`), for How to read this: plain parts as text,
 * number parts as <b class="num"> (tabular mono, text colour, never a data colour). Text nodes only.
 */
export default function WhaleWords({ words }: { words: Words }) {
  return (
    <>
      {words.map((p, i) =>
        p.b ? (
          <b key={i} className="num">
            {p.t}
          </b>
        ) : (
          <Fragment key={i}>{p.t}</Fragment>
        ),
      )}
    </>
  );
}

/**
 * A whale panel's stat tiles from its pure builder (longShortTiles): plain values through the shared StatTiles, a
 * qualifier as TileUnit, a side's dot (`key`), a value colour (`tone`), and a split tile's values each after its
 * side's dot (`cols`). No hooks: usable from server and client components. Text nodes only.
 */
export function WhaleTiles({ tiles }: { tiles: Tile[] }) {
  return (
    <StatTiles
      items={tiles.map((t) => ({
        label: t.label,
        value:
          t.value === null ? null : t.unit ? (
            <>
              {t.value} <TileUnit>{t.unit}</TileUnit>
            </>
          ) : (
            t.value
          ),
        delta: t.delta,
        dot: t.key,
        tone: t.tone,
        cols: t.cols?.map((c) => ({
          key: c.key,
          value:
            c.value === null ? null : c.dot ? (
              <span className="ls-pv">
                <span className={`tile-dot k-${c.dot}`} aria-hidden="true" />
                {c.value}
              </span>
            ) : (
              c.value
            ),
        })),
      }))}
    />
  );
}

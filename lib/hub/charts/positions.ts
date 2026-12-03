// Largest open positions (BUILD-SPEC 7.4): the stat tiles over the table and its "How to read this". The table itself
// is rendered by the whale section (Whales.tsx WhalePositions). Pure: no React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { compactUsd, num, signedCompactUsd } from "../format.ts";
import type { WhalePosition } from "../types";
import type { Tile } from "./liqLevels.ts";

/** Positions in the table, and how many show first at every width (the tiles count these). */
export const POSITIONS_ROWS = 25;
export const POSITIONS_FIRST = 10;

/**
 * The stat tiles over the table, over the 10 rows shown first (largest notional first): how many are shorts (the short
 * colour dot), their summed notional, and their summed unrealized PnL (coloured by sign). No positions: no tiles (the
 * panel shows its empty state).
 */
export function positionsTiles(rows: WhalePosition[]): Tile[] {
  const top = rows.slice(0, POSITIONS_FIRST);
  if (!top.length) return [];
  const shorts = top.filter((p) => p.side === "short").length;
  const n = top.length;
  const notional = top.reduce((s, p) => s + p.notionalUsd, 0);
  const upnl = top.reduce((s, p) => s + p.unrealizedPnlUsd, 0);
  return [
    { label: `Top ${n} shorts`, key: "short", value: `${shorts} of ${n}` },
    { label: `Top ${n} notional`, value: compactUsd(notional) },
    { label: `Top ${n} uPnL`, value: signedCompactUsd(upnl), tone: upnl > 0 ? "up" : upnl < 0 ? "down" : undefined },
  ];
}

/** "How to read this" (the info icon; it opens under the table): data lines only. */
export function positionsHow(total: number, shown: number): { term: string; text: string }[] {
  return [
    { term: "Tracked", text: `${num(total)} positions` },
    { term: "Shown", text: `top ${num(shown)} by notional` },
    { term: "Leverage", text: "the account's setting, cross or isolated" },
  ];
}

// Top traders, 30 days: ranked PnL bars and what they hold now (BUILD-SPEC 7.3).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, hit regions with tooltips, table rows (the tiles and the svg summary are in lib/hub/topTraders.ts). No
// React, no DOM; run-time imports only from the hub's pure modules by .ts path.
//
// Each row's address is a link to Hyperliquid's explorer. A chart model has no links (its marks are aria-hidden), so
// the layout leaves the address's place empty and `topTraderLinkBoxes` gives the boxes where TopTraders.tsx puts real
// HTML links over the figure, from the same geometry.
import { num, shortAddress, signedCompactUsd, signedPct } from "../format.ts";
import { TOP_TRADERS_SHOWN, holdsSigned } from "../topTraders.ts";
import type { Holding, TopTrader } from "../types";
import type { ChartModel, Hit, SvgNode, Tip } from "../viz/model";
import { barPath, r1, textWidth } from "../viz/marks.ts";
import { usd } from "./liqLevels.ts";

/** One ranked row with its holdings (props of TopTraders.tsx); holding undefined when the account did not answer. */
export type TopTraderRow = TopTrader & { rank: number; holding?: Holding };

const ROW_H = 32;
const TOP0 = 22;
const VAL_ROOM = 58;
const ADDR_X = 24;
const THICK = 12;
/** The Holds now column (right aligned at the figure's end), and the address column's width. */
const HOLDS_W = 64;
const ADDR_W = 92;

/** The model's width for a figure `width` px wide (narrower figures scale down). */
export function ttModelWidth(width: number): number {
  return Math.max(Math.round(width), 260);
}

/** The rows of the chart (10 at every width). */
export function chartRows(rows: TopTraderRow[]): TopTraderRow[] {
  return rows.slice(0, TOP_TRADERS_SHOWN);
}

/** Where each row's address link sits over the figure, in model units (CSS px at the model's width). */
export type LinkBox = { x: number; y: number; w: number; h: number };

/** The boxes for the address links (TopTraders.tsx), one per row, in row order. */
export function topTraderLinkBoxes(rows: TopTraderRow[], width: number): LinkBox[] {
  void width;
  return chartRows(rows).map((t, i) => ({ x: ADDR_X, y: TOP0 + i * ROW_H + ROW_H / 2 - 10, w: textWidth(shortAddress(t.address), 12), h: 20 }));
}

/** The model's height for `rows` (the same at every width). */
export function topTradersHeight(rows: TopTraderRow[]): number {
  return TOP0 + chartRows(rows).length * ROW_H + 2;
}

function tipFor(t: TopTraderRow): Tip {
  const rows: Tip["rows"] = [
    { a: signedPct(t.roi, 1), b: "Return on the account, 30 days" },
    { a: usd(t.vlm), b: "Volume traded, 30 days" },
    { a: usd(t.accountValue), b: "Account value now" },
  ];
  const h = t.holding;
  if (!h) rows.push({ a: "n/a", b: "Positions could not be read" });
  else if (h.n === 0) rows.push({ a: "None", b: "Open positions" });
  else {
    rows.push({ key: "long", a: usd(h.longUsd), b: "Long now" });
    rows.push({ key: "short", a: usd(h.shortUsd), b: "Short now" });
    if (h.largest) rows.push({ a: usd(h.largest.notionalUsd), b: `Largest: ${h.largest.coin} ${h.largest.side}` });
  }
  return { value: signedCompactUsd(t.pnl), name: `${shortAddress(t.address)}, PnL over 30 days`, rows };
}

/**
 * Ranked bars, one series in --viz-cat-1 (never the long / short pair), 4px data end, the value at the tip. One line per
 * row: rank (tick colour), the address (an HTML link placed over the figure), the bar from a short baseline tick, and
 * Holds now right aligned as a signed number coloured by side ("-$105M" coral, "+$2.23M" teal, "none" muted). Headers
 * "30D PnL" over the bars and "Holds now" over the last column. No axis: every value is printed. Hits: one per row
 * ("y" mode).
 */
export function layoutTopTraders(rows: TopTraderRow[], width: number): ChartModel {
  const list = chartRows(rows);
  const W = ttModelWidth(width);
  const H = topTradersHeight(rows);
  const x0 = ADDR_X + ADDR_W;
  const x1 = Math.max(x0 + 20, W - HOLDS_W - VAL_ROOM);
  const max = Math.max(1, ...list.map((t) => t.pnl));
  const nodes: SvgNode[] = [
    { t: "text", x: x0, y: 11, s: "30D PnL", c: "t-cap" },
    { t: "text", x: W, y: 11, s: "Holds now", c: "t-cap", a: "end" },
  ];
  const hits: Hit[] = [];
  list.forEach((t, i) => {
    const y0 = TOP0 + i * ROW_H;
    const yc = y0 + ROW_H / 2;
    const ly = yc + 4;
    const key = `t${i}`;
    const L = Math.max(2, (Math.max(0, t.pnl) / max) * (x1 - x0));
    nodes.push({ t: "line", x1: x0 - 0.5, y1: yc - 9, x2: x0 - 0.5, y2: yc + 9, c: "viz-axis" });
    // one neutral series colour: teal and coral mean long and short in the charts beside this one, and these
    // accounts are mostly short
    nodes.push({ t: "path", d: barPath(x0, yc, L, THICK, 1), c: "m-cat1", k: key });
    nodes.push({ t: "text", x: r1(x0 + L + 6), y: r1(ly), s: signedCompactUsd(t.pnl), c: "t-lab", k: key });
    nodes.push({ t: "text", x: 0, y: ly, s: num(t.rank), c: "t-tick" });
    const h = holdsSigned(t.holding);
    nodes.push({ t: "text", x: W, y: ly, s: h.s, c: h.side === "long" ? "t-pos" : h.side === "short" ? "t-neg" : "t-tick", a: "end" });
    hits.push({ key, x: 0, y: y0, w: W, h: ROW_H, cx: r1(Math.min(x0 + L, x1)), cy: yc, tip: tipFor(t) });
  });
  return { w: W, h: H, nodes, hits, hitMode: "y" };
}

/**
 * "How to read this" (the info icon; it opens under the plot): data lines only. The read times, the volume floor for a
 * ranked account, the floor under which Holds now reads none, and how many of the top 10 could not be read (when any).
 */
export function topTradersHow(leaderboardAt: string, positionsAt: string, unread = 0): { dt: string; dd: string }[] {
  const out = [
    { dt: "Leaderboard", dd: leaderboardAt },
    { dt: "Positions", dd: positionsAt },
    { dt: "Min volume", dd: "$1M, 30 days" },
    { dt: "Holds now", dd: "net notional, none under $100K" },
  ];
  if (unread) out.push({ dt: "Not read", dd: `${unread} of 10` });
  return out;
}

export const TOP_TRADERS_TABLE_COLUMNS = [
  { label: "#" },
  { label: "Account" },
  { label: "PnL 30D", numeric: true },
  { label: "Return", numeric: true },
  { label: "Holds now", numeric: true },
];

/** Table rows (all 15): rank, address, PnL, return, holds now. The address cell is a string here; the server adds the
 * explorer link. */
export function topTradersTable(rows: TopTraderRow[]): string[][] {
  return rows.map((t) => [num(t.rank), shortAddress(t.address), signedCompactUsd(t.pnl), signedPct(t.roi, 1), holdsSigned(t.holding).s]);
}

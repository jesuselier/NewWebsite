// Long vs short by coin, diverging bars on one symmetric scale (BUILD-SPEC 7.2).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the stat tiles, the svg summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports
// only from the hub's pure modules by .ts path.
import { num, share, signedCompactUsd } from "../format.ts";
import type { CoinSplit } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";
import { barPath, r1 } from "../viz/marks.ts";
import { linTicks } from "../viz/scale.ts";
import { usd, type Tile, type Words } from "./tiles.ts";

/** Coins in the chart. */
export const LONG_SHORT_ROWS = 10;
/** Under this plot width the row is compact (narrower coin and net columns, 30 px rows); every row is one line. */
export const LONG_SHORT_STACK = 600;

/** The top 10 coins by whale notional (props of LongShortChart.tsx), largest total first. */
export type LongShortInput = { rows: CoinSplit[] };

/** Totals for How to read this (every coin, every tracked account). */
export type LongShortTotals = { coins: number; allLong: number; allShort: number; accountsWithPositions: number; accounts: number; positions: number };

/** The top `n` coins by whale notional (long + short), largest first; ties keep the input order. */
export function topCoins(byCoin: CoinSplit[], n = LONG_SHORT_ROWS): CoinSplit[] {
  return byCoin
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.longUsd + b.c.shortUsd - (a.c.longUsd + a.c.shortUsd) || a.i - b.i)
    .slice(0, n)
    .map((x) => x.c);
}

/** "Net short", "$244M" (the words in tick colour, the amount in label colour); "Even" when the two sides match. */
export function netParts(r: CoinSplit): { word: string; value: string } {
  const net = r.longUsd - r.shortUsd;
  if (net === 0) return { word: "Even", value: "" };
  return { word: net > 0 ? "Net long" : "Net short", value: usd(Math.abs(net)) };
}

/** "Net short $244M". */
export function netWords(r: CoinSplit): string {
  const p = netParts(r);
  return p.value ? `${p.word} ${p.value}` : p.word;
}

/** The scale's half width in USD: one round top for both sides (the largest long or short of the rows). */
export function symmetricMax(rows: CoinSplit[]): number {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.longUsd, r.shortUsd)));
  return linTicks(0, max, 3).hi;
}

const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

/** The net of a row, signed ("-$244M", "+$2.23M", "$0") and its colour class in the plot (t-neg coral, t-pos teal). */
export function netSigned(r: CoinSplit): { s: string; c: string } {
  const net = r.longUsd - r.shortUsd;
  return { s: net === 0 ? "$0" : signedCompactUsd(net), c: net > 0 ? "t-pos" : net < 0 ? "t-neg" : "t-tick" };
}

/**
 * Diverging bars from a 1px zero line: short to the left (coral), long to the right (teal), values at both tips, the
 * net as a signed coloured number at the row's end; headers Short | Long over the bars and Net over the net column.
 * Every row is one line (coin, bars, net); under 600 px the coin and net columns and the rows are narrower. Hits: one
 * per row ("y" mode).
 */
export function layoutLongShort(input: LongShortInput, width: number): ChartModel {
  const rows = input.rows;
  const W = Math.max(Math.round(width), 240);
  const compact = W < LONG_SHORT_STACK;
  const rowH = compact ? 30 : 32;
  const top0 = 24;
  const H = top0 + rows.length * rowH + 4;
  const coinW = compact ? 44 : 64;
  const netW = compact ? 56 : 84;
  const valRoom = compact ? 44 : 56;
  const half = Math.max(20, (W - coinW - netW - 2 * valRoom) / 2);
  const cx = coinW + valRoom + half;
  const vmax = symmetricMax(rows);
  const len = (v: number) => (v > 0 ? Math.max(2, (v / vmax) * half) : 0);
  const thick = compact ? 14 : 16;
  const nodes: SvgNode[] = [
    { t: "text", x: r1(cx - 8), y: 12, s: "Short", c: "t-cap", a: "end" },
    { t: "text", x: r1(cx + 8), y: 12, s: "Long", c: "t-cap" },
    { t: "text", x: W, y: 12, s: "Net", c: "t-cap", a: "end" },
    { t: "line", x1: Math.round(cx) + 0.5, y1: top0 - 4, x2: Math.round(cx) + 0.5, y2: H - 2, c: "viz-axis" },
  ];
  const hits: Hit[] = [];
  rows.forEach((r, i) => {
    const y0 = top0 + i * rowH;
    const yc = y0 + rowH / 2;
    const key = `c${i}`;
    const lS = len(r.shortUsd);
    const lL = len(r.longUsd);
    if (lS) nodes.push({ t: "path", d: barPath(cx - 1, yc, lS, thick, -1), c: "m-short", k: key });
    if (lL) nodes.push({ t: "path", d: barPath(cx + 1, yc, lL, thick, 1), c: "m-long", k: key });
    nodes.push({ t: "text", x: r1(cx - 1 - lS - 6), y: r1(yc + 4), s: usd(r.shortUsd), c: "t-lab", a: "end", k: key });
    nodes.push({ t: "text", x: r1(cx + 1 + lL + 6), y: r1(yc + 4), s: usd(r.longUsd), c: "t-lab", k: key });
    nodes.push({ t: "text", x: 0, y: r1(yc + 4), s: r.coin, c: "t-coin" });
    const n = netSigned(r);
    nodes.push({ t: "text", x: W, y: r1(yc + 4), s: n.s, c: n.c, a: "end" });
    const net = r.longUsd - r.shortUsd;
    const total = r.longUsd + r.shortUsd;
    hits.push({
      key,
      x: 0,
      y: y0,
      w: W,
      h: rowH,
      cx: r1(Math.max(60, Math.min(W - 60, net >= 0 ? cx + lL : cx - lS))),
      cy: r1(yc),
      tip: {
        value: netWords(r),
        name: `${r.coin}, ${plural(r.accounts, "account", "accounts")}`,
        rows: [
          { key: "long", a: usd(r.longUsd), b: `Long, ${plural(r.longN, "position", "positions")}` },
          { key: "short", a: usd(r.shortUsd), b: `Short, ${plural(r.shortN, "position", "positions")}` },
          { a: total > 0 ? share(r.longUsd / total) : "n/a", b: "Long share" },
        ],
      },
    });
  });
  return { w: W, h: H, nodes, hits, hitMode: "y" };
}

/** Of (non-empty) rows: how many are net short and net long, and the row with the biggest gap between its two sides. */
function sides(rows: CoinSplit[]) {
  const shortN = rows.filter((r) => r.shortUsd > r.longUsd).length;
  const longN = rows.filter((r) => r.longUsd > r.shortUsd).length;
  const gap = rows.reduce((best, r) => (Math.abs(r.longUsd - r.shortUsd) > Math.abs(best.longUsd - best.shortUsd) ? r : best), rows[0]);
  return { shortN, longN, gap };
}

/**
 * The stat tiles over the chart, over the coins drawn: the long and the short share of their notional (two decimals
 * that add up to 100.00; each tile carries its side's colour dot, the chart's key) and their total notional with a
 * skew chip (long share minus short share, coloured by the side that leads). No rows: no tiles (the panel shows its
 * empty state).
 */
export function longShortTiles(input: LongShortInput): Tile[] {
  const rows = input.rows;
  if (!rows.length) return [];
  const long = rows.reduce((s, r) => s + r.longUsd, 0);
  const total = long + rows.reduce((s, r) => s + r.shortUsd, 0);
  // whole percents that add up to 100; the chip is their difference, so the three numbers agree at a glance
  const longPct = total > 0 ? Math.round((long / total) * 100) : null;
  const shortPct = longPct === null ? null : 100 - longPct;
  const skew = longPct === null || shortPct === null ? null : longPct - shortPct;
  return [
    { label: "Longs", key: "long", value: longPct === null ? null : `${longPct}%` },
    { label: "Shorts", key: "short", value: shortPct === null ? null : `${shortPct}%` },
    {
      label: "Total notional",
      value: usd(total),
      delta:
        skew === null
          ? undefined
          : { text: skew > 0 ? `Net long ${skew}%` : skew < 0 ? `Net short ${-skew}%` : "Even", dir: skew > 0 ? "long" : skew < 0 ? "short" : "flat" },
    },
  ];
}

/**
 * The figure's svg summary (its <desc>, never shown): "Net short in all 10 of their largest coins; the biggest gap is
 * BTC, $91.6M long vs $336M short." The same numbers as the tiles.
 */
export function longShortAnswer(input: LongShortInput): string {
  const rows = input.rows;
  if (!rows.length) return "None of the tracked accounts holds a position right now.";
  const n = rows.length;
  const { shortN, longN, gap } = sides(rows);
  const lead =
    shortN === n
      ? `Net short in all ${n} of their largest coins`
      : longN === n
        ? `Net long in all ${n} of their largest coins`
        : shortN > longN
          ? `Net short in ${shortN} of their ${n} largest coins`
          : longN > shortN
            ? `Net long in ${longN} of their ${n} largest coins`
            : `Net long in ${longN} and net short in ${shortN} of their ${n} largest coins`;
  return `${lead}; the biggest gap is ${gap.coin}, ${usd(gap.longUsd)} long vs ${usd(gap.shortUsd)} short.`;
}

/**
 * "How to read this" (the info icon; it opens under the plot): data lines only. Every coin's totals, the accounts that
 * hold positions, and the biggest gap among the coins drawn.
 */
export function longShortHow(input: LongShortInput, t: LongShortTotals): { dt: string; dd: Words }[] {
  const out: { dt: string; dd: Words }[] = [
    { dt: "All coins", dd: [{ t: num(t.coins), b: true }, { t: " · long " }, { t: usd(t.allLong), b: true }, { t: " · short " }, { t: usd(t.allShort), b: true }] },
    { dt: "Accounts", dd: [{ t: `${num(t.accountsWithPositions)} of ${num(t.accounts)}`, b: true }, { t: ` · ${num(t.positions)} positions` }] },
  ];
  if (input.rows.length) {
    const { gap } = sides(input.rows);
    out.push({ dt: "Biggest gap", dd: [{ t: gap.coin, b: true }, { t: ` · ${netSigned(gap).s}` }] });
  }
  return out;
}

export const LONG_SHORT_TABLE_COLUMNS = [
  { label: "Coin" },
  { label: "Long", numeric: true },
  { label: "Short", numeric: true },
  { label: "Net", numeric: true },
  { label: "Long share", numeric: true },
  { label: "Accounts", numeric: true },
];

export function longShortTable(input: LongShortInput): string[][] {
  return input.rows.map((r) => {
    const total = r.longUsd + r.shortUsd;
    return [r.coin, usd(r.longUsd), usd(r.shortUsd), netSigned(r).s, total > 0 ? share(r.longUsd / total) : "n/a", num(r.accounts)];
  });
}

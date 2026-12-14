// Long vs short by coin, diverging bars on one symmetric scale (BUILD-SPEC 7.2).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the stat tiles, the svg summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports
// only from the hub's pure modules by .ts path.
import { NA, num, share, signedCompactUsd, usdPrice } from "../format.ts";
import type { CoinSplit } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";
import { barPath, r1 } from "../viz/marks.ts";
import { linTicks } from "../viz/scale.ts";
import { toneOf, usd, type Tile, type Tone, type Words } from "./tiles.ts";

/** Coins in the chart. */
export const LONG_SHORT_ROWS = 10;
/** Under this plot width the row is compact (narrower coin and net columns, 30 px rows); every row is one line. */
export const LONG_SHORT_STACK = 600;
/**
 * From this plot width (a panel body of 880 px or more, where the page shows the wide server variant) each row also
 * shows its sides' average entry and uPnL in four columns after Net (Dec 14, 2026). Narrower plots keep them in the
 * row's tooltip and the table view.
 */
export const LONG_SHORT_COLS = 840;
/** The four columns after Net, short before long as the bars are drawn: their heads and width. */
const COLS = ["Avg entry S", "Avg entry L", "uPnL S", "uPnL L"] as const;
const COL_W = 84;

/** The top 10 coins by whale notional (props of LongShortChart.tsx), largest total first. */
export type LongShortInput = { rows: CoinSplit[] };

/**
 * Totals over every coin the tracked accounts hold (not only the 10 drawn), for the stat tiles and How to read this:
 * the notional and the uPnL of each side (a uPnL is null when one coin's is), the 10 drawn coins' notional, and the
 * counts.
 */
export type LongShortTotals = {
  coins: number;
  allLong: number;
  allShort: number;
  longPnl: number | null;
  shortPnl: number | null;
  shownLong: number;
  shownShort: number;
  accountsWithPositions: number;
  accounts: number;
  positions: number;
};

/** A sum of uPnL over coins: null as soon as one coin's is unknown (never a total over part of the coins). */
function pnlSum(xs: (number | null)[]): number | null {
  let s = 0;
  for (const x of xs) {
    if (x === null || !Number.isFinite(x)) return null;
    s += x;
  }
  return s;
}

/** The totals the tiles and How to read this give, over every coin in `byCoin` (the cached entry's), and the drawn rows. */
export function longShortTotals(
  byCoin: CoinSplit[],
  shown: CoinSplit[],
  counts: { accountsWithPositions: number; accounts: number; positions: number },
): LongShortTotals {
  return {
    coins: byCoin.length,
    allLong: byCoin.reduce((s, c) => s + c.longUsd, 0),
    allShort: byCoin.reduce((s, c) => s + c.shortUsd, 0),
    longPnl: pnlSum(byCoin.map((c) => c.longPnl)),
    shortPnl: pnlSum(byCoin.map((c) => c.shortPnl)),
    shownLong: shown.reduce((s, c) => s + c.longUsd, 0),
    shownShort: shown.reduce((s, c) => s + c.shortUsd, 0),
    ...counts,
  };
}

/**
 * The fewest positions a side needs before the page shows its average entry and uPnL. A side of one or two positions
 * would publish one account's entry and uPnL nearly exactly, enough to find it on Hyperliquid's public explorer, so
 * such a side reads n/a there (its notional still counts). The totals over every coin are sums and stay whole.
 */
export const MIN_SIDE_N = 3;

/**
 * A row as the page's props carry it (they travel twice, in the HTML and in the RSC payload): notional in whole
 * dollars; the entries and uPnL exactly as read (20 numbers), so each is rounded once, where it is shown ("$68,827"
 * from 68,827.45 would read "$68,828" from a 6 digit copy); a side under MIN_SIDE_N positions without them (null).
 */
export function roundSplit(c: CoinSplit): CoinSplit {
  const thinL = c.longN > 0 && c.longN < MIN_SIDE_N;
  const thinS = c.shortN > 0 && c.shortN < MIN_SIDE_N;
  return {
    ...c,
    longUsd: Math.round(c.longUsd),
    shortUsd: Math.round(c.shortUsd),
    ...(thinL ? { longEntry: null, longPnl: null } : {}),
    ...(thinS ? { shortEntry: null, shortPnl: null } : {}),
  };
}

/** A side's average entry as the page writes it: a USD price ("$58,528", "$1,878", "$73.49", "$0.003830"), else n/a. */
export function entryText(x: number | null): string {
  return x === null ? NA : usdPrice(x);
}

/** A uPnL as the page writes it, signed ("+$75.9M", "-$2.87M", "$0"), else n/a; and its direction's colour. */
export function pnlParts(x: number | null): { s: string; tone: Tone | undefined } {
  if (x === null) return { s: NA, tone: undefined };
  const s = signedCompactUsd(x);
  return { s, tone: s === "$0" ? undefined : toneOf(x) };
}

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

/** The colour class of a signed amount in the plot: teal up, coral down, tick colour for $0 and n/a. */
const toneClass = (t: Tone | undefined) => (t === "up" ? "t-pos" : t === "down" ? "t-neg" : "t-tick");

/**
 * Diverging bars from a 1px zero line: short to the left (coral), long to the right (teal), values at both tips, the
 * net as a signed coloured number in its column; headers Short | Long over the bars and Net over the net column.
 * Every row is one line (coin, bars, net); under 600 px the coin and net columns and the rows are narrower. From
 * LONG_SHORT_COLS the row goes on with four columns, short before long as the bars are drawn: each side's average
 * entry (label colour) and uPnL (signed, teal up, coral down). Hits: one per row ("y" mode); the tooltip has every
 * figure of the row at every width.
 */
export function layoutLongShort(input: LongShortInput, width: number): ChartModel {
  const rows = input.rows;
  const W = Math.max(Math.round(width), 240);
  const compact = W < LONG_SHORT_STACK;
  const cols = W >= LONG_SHORT_COLS;
  const colsW = cols ? COLS.length * COL_W : 0;
  const rowH = compact ? 30 : 32;
  const top0 = 24;
  const H = top0 + rows.length * rowH + 4;
  const coinW = compact ? 44 : 64;
  const netW = compact ? 56 : 84;
  const valRoom = compact ? 44 : 56;
  const half = Math.max(20, (W - coinW - netW - colsW - 2 * valRoom) / 2);
  const cx = coinW + valRoom + half;
  // the net column's right edge, then each extra column's (right aligned, like the net)
  const netX = W - colsW;
  const colX = (i: number) => netX + (i + 1) * COL_W;
  const vmax = symmetricMax(rows);
  const len = (v: number) => (v > 0 ? Math.max(2, (v / vmax) * half) : 0);
  const thick = compact ? 14 : 16;
  const nodes: SvgNode[] = [
    { t: "text", x: r1(cx - 8), y: 12, s: "Short", c: "t-cap", a: "end" },
    { t: "text", x: r1(cx + 8), y: 12, s: "Long", c: "t-cap" },
    { t: "text", x: netX, y: 12, s: "Net", c: "t-cap", a: "end" },
    ...(cols ? COLS.map((s, i): SvgNode => ({ t: "text", x: colX(i), y: 12, s, c: "t-cap", a: "end" })) : []),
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
    nodes.push({ t: "text", x: netX, y: r1(yc + 4), s: n.s, c: n.c, a: "end" });
    const pS = pnlParts(r.shortPnl);
    const pL = pnlParts(r.longPnl);
    if (cols) {
      const cells: { s: string; c: string }[] = [
        { s: entryText(r.shortEntry), c: r.shortEntry === null ? "t-tick" : "t-lab" },
        { s: entryText(r.longEntry), c: r.longEntry === null ? "t-tick" : "t-lab" },
        { s: pS.s, c: toneClass(pS.tone) },
        { s: pL.s, c: toneClass(pL.tone) },
      ];
      cells.forEach((cell, j) => nodes.push({ t: "text", x: colX(j), y: r1(yc + 4), s: cell.s, c: cell.c, a: "end" }));
    }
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
          ...(r.longN ? [{ a: entryText(r.longEntry), b: "Long avg entry" }, { a: pL.s, b: "Long uPnL" }] : []),
          { key: "short", a: usd(r.shortUsd), b: `Short, ${plural(r.shortN, "position", "positions")}` },
          ...(r.shortN ? [{ a: entryText(r.shortEntry), b: "Short avg entry" }, { a: pS.s, b: "Short uPnL" }] : []),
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
 * The stat tiles over the chart, over every coin the tracked accounts hold (the chart draws the 10 largest; its source
 * line says so). Four tiles: the long and the short share of their notional in one split tile (whole percents that add
 * up to 100, each after its side's colour dot, the chart's key), their total notional with a skew chip (long share
 * minus short share, coloured by the side that leads; its width kept for "Net short 00%"), then each side's uPnL
 * (signed, teal up, coral down; n/a when one coin's is unknown). No notional at all: no tiles (the panel shows its
 * empty state).
 */
export function longShortTiles(t: Pick<LongShortTotals, "allLong" | "allShort" | "longPnl" | "shortPnl">): Tile[] {
  const total = t.allLong + t.allShort;
  if (!(total > 0)) return [];
  // whole percents that add up to 100; the chip is their difference, so the three numbers agree at a glance
  const longPct = Math.round((t.allLong / total) * 100);
  const shortPct = 100 - longPct;
  const skew = longPct - shortPct;
  const pnl = (label: string, x: number | null): Tile => {
    const p = pnlParts(x);
    return x === null ? { label, value: null } : p.tone ? { label, value: p.s, tone: p.tone } : { label, value: p.s };
  };
  return [
    {
      label: "Long and short share",
      value: null,
      cols: [
        { key: "Longs", value: `${longPct}%`, dot: "long" },
        { key: "Shorts", value: `${shortPct}%`, dot: "short" },
      ],
    },
    {
      label: "Total notional",
      value: usd(total),
      delta: {
        text: skew > 0 ? `Net long ${skew}%` : skew < 0 ? `Net short ${-skew}%` : "Even",
        dir: skew > 0 ? "long" : skew < 0 ? "short" : "flat",
        room: "Net short 00%",
      },
    },
    pnl("Longs uPnL", t.longPnl),
    pnl("Shorts uPnL", t.shortPnl),
  ];
}

/** The source line over the chart, in its parts (joined with " · "): whose positions, and what the chart draws of
 * them: "Hyperliquid", "150 largest accounts", "top 10 of 176 coins". */
export function longShortSource(accounts: number, drawn: number, coins: number): string[] {
  return ["Hyperliquid", `${num(accounts)} largest accounts`, `top ${num(drawn)} of ${num(coins)} coins`];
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
 * "How to read this" (the info icon; it opens under the plot): data lines only. Every coin's totals (the tiles'), the
 * 10 drawn coins' notional, the accounts that hold positions, how the average entry and the uPnL are measured, and the
 * biggest gap among the coins drawn.
 */
export function longShortHow(input: LongShortInput, t: LongShortTotals): { dt: string; dd: Words }[] {
  const out: { dt: string; dd: Words }[] = [
    { dt: "All coins", dd: [{ t: num(t.coins), b: true }, { t: " · long " }, { t: usd(t.allLong), b: true }, { t: " · short " }, { t: usd(t.allShort), b: true }] },
    { dt: `Top ${num(input.rows.length)}`, dd: [{ t: "long " }, { t: usd(t.shownLong), b: true }, { t: " · short " }, { t: usd(t.shownShort), b: true }] },
    { dt: "Accounts", dd: [{ t: `${num(t.accountsWithPositions)} of ${num(t.accounts)}`, b: true }, { t: ` · ${num(t.positions)} positions` }] },
    { dt: "Avg entry", dd: [{ t: `size weighted, per side of ${MIN_SIDE_N}+ positions` }] },
    { dt: "uPnL", dd: [{ t: "at Hyperliquid's mark when read, not live" }] },
  ];
  if (input.rows.length) {
    const { gap } = sides(input.rows);
    out.push({ dt: "Biggest gap", dd: [{ t: gap.coin, b: true }, { t: ` · ${netSigned(gap).s}` }] });
  }
  return out;
}

/** The table view: the chart's rows in full, each side's average entry and uPnL after them (long before short, as
 * the notional columns). */
export const LONG_SHORT_TABLE_COLUMNS = [
  { label: "Coin" },
  { label: "Long", numeric: true },
  { label: "Short", numeric: true },
  { label: "Net", numeric: true },
  { label: "Long share", numeric: true },
  { label: "Accounts", numeric: true },
  { label: "Avg entry L", numeric: true },
  { label: "Avg entry S", numeric: true },
  { label: "uPnL L", numeric: true },
  { label: "uPnL S", numeric: true },
];

export function longShortTable(input: LongShortInput): string[][] {
  return input.rows.map((r) => {
    const total = r.longUsd + r.shortUsd;
    return [
      r.coin,
      usd(r.longUsd),
      usd(r.shortUsd),
      netSigned(r).s,
      total > 0 ? share(r.longUsd / total) : "n/a",
      num(r.accounts),
      entryText(r.longEntry),
      entryText(r.shortEntry),
      pnlParts(r.longPnl).s,
      pnlParts(r.shortPnl).s,
    ];
  });
}

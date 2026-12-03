// Long vs short by coin, diverging bars on one symmetric scale (BUILD-SPEC 7.2).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the answer sentence, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { num, share } from "../format.ts";
import type { CoinSplit } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";
import { barPath, r1, textWidth } from "../viz/marks.ts";
import { linTicks } from "../viz/scale.ts";
import { usd, type Words } from "./liqLevels.ts";

/** Coins in the chart. */
export const LONG_SHORT_ROWS = 10;
/** Under this plot width a row stacks: the coin and its net on one line, the bars on the next (always at half width). */
export const LONG_SHORT_STACK = 720;

/** The top 10 coins by whale notional (props of LongShortChart.tsx), largest total first. */
export type LongShortInput = { rows: CoinSplit[] };

/** Totals for the answer and the footnote (every coin, every tracked account). */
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

/**
 * Diverging bars from a 1px zero line: short to the left (coral), long to the right (teal), values at both tips, the
 * net in text colour at the row's end, captions SHORT | LONG over the axis. Rows stack under 720 px (coin and net on one
 * line, the bars below); from 720 px the coin, bars and net share one line. Hits: one per row ("y" mode).
 */
export function layoutLongShort(input: LongShortInput, width: number): ChartModel {
  const rows = input.rows;
  const W = Math.max(Math.round(width), 240);
  const stacked = W < LONG_SHORT_STACK;
  const rowH = stacked ? 50 : 34;
  const top0 = 26;
  const H = top0 + rows.length * rowH + 4;
  const coinW = stacked ? 0 : 64;
  const netW = stacked ? 0 : 150;
  const valRoom = stacked ? 50 : 56;
  const half = Math.max(20, (W - coinW - netW - 2 * valRoom) / 2);
  const cx = coinW + valRoom + half;
  const vmax = symmetricMax(rows);
  const len = (v: number) => (v > 0 ? Math.max(2, (v / vmax) * half) : 0);
  const thick = stacked ? 14 : 16;
  const nodes: SvgNode[] = [
    { t: "text", x: r1(cx - 10), y: 12, s: "SHORT", c: "t-cap", a: "end" },
    { t: "text", x: r1(cx + 10), y: 12, s: "LONG", c: "t-cap" },
    { t: "line", x1: Math.round(cx) + 0.5, y1: top0 - 6, x2: Math.round(cx) + 0.5, y2: H - 2, c: "viz-axis" },
  ];
  if (!stacked) nodes.push({ t: "text", x: W, y: 12, s: "NET", c: "t-cap", a: "end" });
  const hits: Hit[] = [];
  rows.forEach((r, i) => {
    const y0 = top0 + i * rowH;
    const yc = stacked ? y0 + 34 : y0 + rowH / 2;
    const ly = stacked ? y0 + 14 : yc + 4;
    const key = `c${i}`;
    const lS = len(r.shortUsd);
    const lL = len(r.longUsd);
    if (lS) nodes.push({ t: "path", d: barPath(cx - 1, yc, lS, thick, -1), c: "m-short", k: key });
    if (lL) nodes.push({ t: "path", d: barPath(cx + 1, yc, lL, thick, 1), c: "m-long", k: key });
    nodes.push({ t: "text", x: r1(cx - 1 - lS - 6), y: r1(yc + 4), s: usd(r.shortUsd), c: "t-lab", a: "end", k: key });
    nodes.push({ t: "text", x: r1(cx + 1 + lL + 6), y: r1(yc + 4), s: usd(r.longUsd), c: "t-lab", k: key });
    nodes.push({ t: "text", x: 0, y: r1(ly), s: r.coin, c: "t-coin" });
    const np = netParts(r);
    if (np.value) {
      nodes.push({ t: "text", x: W, y: r1(ly), s: np.value, c: "t-lab", a: "end" });
      nodes.push({ t: "text", x: W - textWidth(np.value, 12) - 6, y: r1(ly), s: np.word, c: "t-tick", a: "end" });
    } else nodes.push({ t: "text", x: W, y: r1(ly), s: np.word, c: "t-tick", a: "end" });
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

/** One sentence: "Net short in all 10 of their largest coins; the biggest gap is BTC, $91.6M long vs $336M short." */
export function longShortAnswerWords(input: LongShortInput): Words {
  const rows = input.rows;
  if (!rows.length) return [{ t: "None of the tracked accounts holds a position right now." }];
  const n = rows.length;
  const shortN = rows.filter((r) => r.shortUsd > r.longUsd).length;
  const longN = rows.filter((r) => r.longUsd > r.shortUsd).length;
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
  const gap = rows.reduce((best, r) => (Math.abs(r.longUsd - r.shortUsd) > Math.abs(best.longUsd - best.shortUsd) ? r : best), rows[0]);
  // one figure emphasised: the bigger side of the biggest gap
  return [
    { t: `${lead}; the biggest gap is ${gap.coin}, ` },
    { t: usd(gap.longUsd), b: gap.longUsd > gap.shortUsd },
    { t: " long vs " },
    { t: usd(gap.shortUsd), b: gap.shortUsd >= gap.longUsd },
    { t: " short." },
  ];
}

export function longShortAnswer(input: LongShortInput): string {
  return longShortAnswerWords(input)
    .map((p) => p.t)
    .join("");
}

/**
 * "How to read this", under the plot: every coin's totals, which coins are drawn and what notional means, how many
 * accounts hold positions, the hedge caveat and the scope.
 */
export function longShortHow(input: LongShortInput, t: LongShortTotals): { dt: string; dd: Words }[] {
  return [
    {
      dt: "All coins",
      dd: [
        { t: `All ${num(t.coins)} coins with whale positions: long ` },
        { t: usd(t.allLong), b: true },
        { t: ", short " },
        { t: usd(t.allShort), b: true },
        { t: `. ${num(t.accountsWithPositions)} of the ${num(t.accounts)} accounts hold positions (${num(t.positions)} in all).` },
      ],
    },
    { dt: "Drawn", dd: [{ t: `The ${input.rows.length} coins with the most whale notional (position size times price), short to the left, long to the right.` }] },
    { dt: "Hedges", dd: [{ t: "Large accounts include market makers, so some positions are hedges." }] },
    {
      dt: "Scope",
      dd: [{ t: "Crypto perps on Hyperliquid's main market only: stock, index and commodity perps on builder-deployed markets (such as xyz:SP500) are not read." }],
    },
  ];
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
    return [r.coin, usd(r.longUsd), usd(r.shortUsd), netWords(r), total > 0 ? share(r.longUsd / total) : "n/a", num(r.accounts)];
  });
}

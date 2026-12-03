// Liquidation levels, with the 30-day price path on the same price axis (BUILD-SPEC 7.1).
// Pure layout (BUILD-SPEC section 5): data and a width in, ChartModels out (lib/hub/viz/model.ts): plain numbers and
// strings, the stat tiles, the svg summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports
// only from the hub's pure modules by .ts path.
//
// The chart is TWO figures side by side that share one price (y) scale: the price figure on the left (the y axis and the
// 4h closes up to the mark now; a crosshair that snaps to each close) and the ladder figure on the right (whale
// notional per price band; the nearest band within 12 px is hit). Two figures, because the two halves are read
// differently (a time series and a set of bands): each has its own hover rule, keyboard stop and tooltip. Their widths
// come from one CSS split (charts-whales.css, liqSplit below), and both use the same height and y scale, so the grid,
// the mark line and the bands line up across the pair.
import { PATH_STEP, type LadderWindow } from "../liquidation.ts";
import { compactUsd, num, price, signedPct, usdPrice, utcDay, utcTime } from "../format.ts";
import type { Ladder, LadderBand, LadderFold, LiqCoin, PathPoint } from "../types";
import type { ChartModel, Hit, SvgNode, Tip } from "../viz/model";
import { barPath, linePath, placeLabels, r1, textWidth } from "../viz/marks.ts";
import { DAY, axisNum, axisUsd, linTicks, niceStep } from "../viz/scale.ts";

/** Text with some parts set as numbers (`b`: rendered as <b class="num">, tabular mono, text colour). */
export type Words = { t: string; b?: boolean }[];
export const wordsText = (w: Words): string => w.map((p) => p.t).join("");

/**
 * One stat tile as plain values (StatTiles.tsx renders it): a label of at most 4 words, no colon; the value (null: the
 * hub's muted n/a); optionally a muted qualifier after it (`unit`), a side's colour dot before the label (`key`: the
 * chart's legend for that side, so the plot needs no key of its own), the value in a side's or a direction's colour
 * (`tone`) and a delta chip (`dir`: up teal, down coral, or coloured by side: long teal, short coral).
 */
export type Tile = {
  label: string;
  value: string | null;
  unit?: string;
  key?: "long" | "short";
  tone?: Tone;
  delta?: { text: string; dir: "up" | "down" | "flat" | "long" | "short" };
};

/** A value's colour: a side (long teal, short coral) or a direction (up teal, down coral). */
export type Tone = "long" | "short" | "up" | "down";

/** The tone of a signed amount as it prints (none for zero). */
export function toneOf(x: number): Tone | undefined {
  return x > 0 ? "up" : x < 0 ? "down" : undefined;
}

/** USD notional, 3 significant digits ("$51.9M"); nothing reads "$0" (never "$0.00"). */
export function usd(x: number): string {
  return Math.abs(x) < 0.5 ? "$0" : compactUsd(x);
}

/** One coin as the chart draws it (built in LiqLevels.tsx from the props the server sends). */
export type LiqCoinInput = {
  coin: LiqCoin;
  ladder: Ladder;
  window: LadderWindow;
  /** 4h closes, 30 days, null entries for gaps; null when the price paths are expired or missing. */
  closes: (PathPoint | null)[] | null;
  /** When the closes were read (the last candle is still open until its open time + 4h). */
  closesAsOf: number | null;
  /** Whale accounts asked (150) and how many answered. */
  accounts: { queried: number; answered: number };
};

/** The panel body width under which the chart takes its phone layout (the CSS container query uses the same 600). */
export const LIQ_PHONE_BODY = 600;

type Geo = { H: number; T: number; foot: number; yAx: number; gap: number; val: number; split: number };
// H: figure height. T: room above the plot (the ladder's "above" marker, one line). foot: a strip under the plot (the
// ladder's "below" marker). yAx: the y axis column. gap: air between the price path and the ladder (part of the price
// figure). val: room right of the longest bar for its value. split: the price figure's share of the row (58.9% leaves
// 55% of the plot space to the price path at a 1,000 px row; half the row on a phone).
const DESK: Geo = { H: 420, T: 24, foot: 18, yAx: 54, gap: 24, val: 58, split: 0.589 };
const PHONE: Geo = { H: 380, T: 24, foot: 18, yAx: 46, gap: 12, val: 50, split: 0.5 };
/** Value labels: the 3 largest bands of each side, largest first, each kept only while it touches no other label or bar. */
const LABELS_PER_SIDE = 3;
const B = 26;
const geo = (phone: boolean): Geo => (phone ? PHONE : DESK);

/**
 * The price figure's width for a chart row `total` px wide (charts-whales.css sets the same split: 58.9%, 50% on
 * phones). A share of the row, never a fixed part plus a share, so before the browser lays the pair out at its exact
 * widths both server variants scale by the same factor and the two halves stay aligned.
 */
export function liqSplit(total: number, phone: boolean): number {
  return Math.round(total * geo(phone).split);
}

const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const positions = (n: number) => plural(n, "position", "positions");
const pctFrom = (v: number, mark: number) => signedPct(v / mark - 1, 0);

/** "70,000 to 72,000" for the band [lo, lo + step). */
export function bandText(lo: number, step: number): string {
  return `${axisNum(lo, step)} to ${axisNum(lo + step, step)}`;
}

/** The shared price scale: window to [T, H - B - foot], 7 gridlines of a round step, and the mark's y. */
function frame(input: LiqCoinInput, g: Geo) {
  const { lo, hi } = input.window;
  const y0 = g.T;
  const y1 = g.H - B - g.foot;
  const span = hi - lo || 1;
  const y = (v: number) => y0 + ((hi - v) / span) * (y1 - y0);
  const tickStep = niceStep(span / 7);
  const ticks: number[] = [];
  for (let k = Math.ceil(lo / tickStep - 1e-9); k * tickStep <= hi + tickStep * 1e-9; k++) ticks.push(Number((k * tickStep).toPrecision(12)));
  return { y, y0, y1, ticks, tickStep, markY: Math.round(y(input.ladder.mark)) + 0.5 };
}

/** A price tick with its unit: "$80K" from 10,000 up, else "$1,500", "$70", "$2.5". */
export function priceTick(v: number, step: number): string {
  return v >= 10_000 ? axisUsd(v) : `$${axisNum(v, step)}`;
}

/** A message's baseline kept 30 px or more from the mark line (above it), so the line never runs through it. */
function clearOfMark(y: number, markY: number): number {
  return Math.abs(y - markY) < 30 ? r1(markY - 30) : r1(y);
}

/** Cumulative notional from the mark outward: shorts up through each band at or above the mark, longs down. */
function cumulative(bands: LadderBand[], mark: number, step: number) {
  const short = new Map<number, number>();
  const long = new Map<number, number>();
  let s = 0;
  for (const b of [...bands].sort((a, c) => a.lo - c.lo)) {
    if (b.shortN && b.lo + step > mark) short.set(b.lo, (s += b.shortUsd));
  }
  let l = 0;
  for (const b of [...bands].sort((a, c) => c.lo - a.lo)) {
    if (b.longN && b.lo < mark) long.set(b.lo, (l += b.longUsd));
  }
  return { short, long };
}

// ------------------------------------------------------------------------------------------------------------------
// The price figure (left): y axis, gridlines, the mark line and its axis tag, the 4h closes.

/**
 * The left figure at `width`: the y axis (prices with their unit, "$80K"), the 30-day path of 4h closes (1.5px price
 * line) that ends at the mark now (its end dot), the mark line, date ticks (weekly back from the last day, at most 5; 2
 * on phones). No caption: the ticks carry the unit and the tiles the price. Hits: one per close plus the mark now ("x"
 * mode, a crosshair snaps to it). Without closes the plot says "Price path unavailable" and keeps the axis for the ladder.
 */
export function layoutLiqPrice(input: LiqCoinInput, width: number, phone: boolean): ChartModel {
  const g = geo(phone);
  const W = Math.max(Math.round(width), g.yAx + g.gap + 40);
  const H = g.H;
  const T = g.T;
  const f = frame(input, g);
  const { mark } = input.ladder;
  const px0 = g.yAx;
  const px1 = W - g.gap;
  const nodes: SvgNode[] = [];
  for (const v of f.ticks) {
    const yy = Math.round(f.y(v)) + 0.5;
    nodes.push({ t: "line", x1: px0, y1: yy, x2: W, y2: yy, c: "viz-grid" });
    nodes.push({ t: "text", x: g.yAx - 10, y: yy + 4, s: priceTick(v, f.tickStep), c: "t-tick", a: "end" });
  }
  nodes.push({ t: "line", x1: px0, y1: f.markY, x2: W, y2: f.markY, c: "viz-ref" });

  const points = input.closes ?? [];
  const real = points.filter((p): p is PathPoint => p !== null);
  const hits: Hit[] = [];
  if (real.length >= 2) {
    const t0 = real[0][0];
    const tLast = real[real.length - 1][0];
    // the line runs on to the mark now (read with the positions), so it ends exactly on the mark line
    const tNow = Math.max(tLast + PATH_STEP / 2, input.closesAsOf ?? tLast);
    const px = (t: number) => px0 + ((t - t0) / (tNow - t0 || 1)) * (px1 - px0);
    // date ticks: weekly back from the last day, kept from the right while they do not collide (gap 10 px)
    const lastDay = Math.floor(tLast / DAY) * DAY;
    let leftEdge = Infinity;
    for (let t = lastDay, kept = 0; t >= t0 && kept < (phone ? 2 : 5); t -= 7 * DAY) {
      const x = px(t);
      const s = utcDay(t);
      const w = textWidth(s, 11);
      const a = x + w / 2 > px1 ? "end" : "middle";
      const r = a === "end" ? x : x + w / 2;
      const l = r - w;
      if (r > leftEdge - 10 || l < px0 - 2) continue;
      nodes.push({ t: "line", x1: Math.round(x) + 0.5, y1: H - B, x2: Math.round(x) + 0.5, y2: H - B + 4, c: "viz-axis" });
      nodes.push({ t: "text", x: r1(x), y: H - 8, s, c: "t-tick", a });
      leftEdge = l;
      kept++;
    }
    const line: ([number, number] | null)[] = points.map((p) => (p ? [px(p[0]), f.y(p[1])] : null));
    line.push([px(tNow), f.markY]);
    nodes.push({ t: "path", d: linePath(line), c: "viz-price" });
    nodes.push({ t: "circle", cx: r1(px(tNow)), cy: f.markY, r: 4, c: "m-price ring2" });
    const slot = (px1 - px0) / Math.max(1, real.length);
    real.forEach(([t, v], i) => {
      const cx = r1(px(t));
      const cy = r1(f.y(v));
      const closeAt = t + PATH_STEP;
      const open = input.closesAsOf !== null && closeAt > input.closesAsOf;
      const when = open ? `${utcTime(input.closesAsOf as number)}, latest, candle still open` : `${utcTime(closeAt)}, 4h close`;
      hits.push({
        key: `p${i}`,
        x: r1(cx - slot / 2),
        y: T - 4,
        w: r1(Math.max(1, slot)),
        h: f.y1 - T + 4,
        cx,
        cy,
        dots: [{ x: cx, y: cy }],
        tip: { value: price(v), name: when, rows: [{ a: signedPct(v / mark - 1, 1), b: "vs the mark now" }] },
      });
    });
    const nx = r1(px(tNow));
    hits.push({ key: "pnow", x: r1(nx - slot / 2), y: T - 4, w: r1(Math.max(1, slot)), h: f.y1 - T + 4, cx: nx, cy: f.markY, dots: [{ x: nx, y: f.markY }], tip: { value: price(mark), name: "Mark now" } });
  } else {
    const cx = (px0 + px1) / 2;
    const cy = clearOfMark((T + f.y1) / 2, f.markY);
    if (px1 - px0 >= 170) nodes.push({ t: "text", x: cx, y: cy, s: "Price path unavailable", c: "t-empty halo", a: "middle" });
    else {
      nodes.push({ t: "text", x: cx, y: cy - 9, s: "Price path", c: "t-empty halo", a: "middle" });
      nodes.push({ t: "text", x: cx, y: cy + 9, s: "unavailable", c: "t-empty halo", a: "middle" });
    }
  }
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: T - 4, y1: f.y1 } };
}

/** The price figure's svg desc: the path's range in words. */
export function liqPriceAnswer(input: LiqCoinInput): string {
  const real = (input.closes ?? []).filter((p): p is PathPoint => p !== null);
  if (real.length < 2) return `${input.coin} price path unavailable right now.`;
  const vs = real.map((p) => p[1]);
  return `${input.coin} 4h closes from ${utcDay(real[0][0])} to ${utcDay(real[real.length - 1][0])}: low ${price(Math.min(...vs))}, high ${price(Math.max(...vs))}, latest ${price(vs[vs.length - 1])}.`;
}

// ------------------------------------------------------------------------------------------------------------------
// The ladder figure (right): whale notional per price band on the shared price scale.

type BandItem = { b: LadderBand; key: string; yc: number; band: number; thick: number; end: number };
type Box = { x: number; y: number; w: number; h: number };
/** Two boxes come within `gap` px of each other. */
const boxesMeet = (a: Box, b: Box, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * The right figure at `width`: horizontal bars from a 1px baseline, one per band in the window (long teal, short
 * coral, a mixed band long first then a 2px gap), band height = one step of price minus a 2px gap, at most 24 px;
 * the mark line; a notional axis at the bottom ($0 to a round top; only the ends on phones); what the window leaves
 * out as two numbers at its edges ("↑ $126M" over the plot, "↓ $85.4M" under it); value labels on the 3 largest bands
 * of each side, largest first, the same rule at every width, each kept only while it touches no other label or bar. No
 * key: the tiles' coloured dots name the sides. Hits: one per band, top to bottom ("y" mode, reach 12 px).
 */
export function layoutLiqLadder(input: LiqCoinInput, width: number, phone: boolean): ChartModel {
  const g = geo(phone);
  const W = Math.max(Math.round(width), g.val + 60);
  const H = g.H;
  const T = g.T;
  const f = frame(input, g);
  const { ladder, window: win } = input;
  const { mark, step } = ladder;
  const base = 1;
  const bx1 = W - g.val;
  const maxV = Math.max(1, ...win.bands.map((b) => b.longUsd + b.shortUsd));
  const xt = linTicks(0, maxV, 4);
  const bx = (v: number) => base + (v / xt.hi) * (bx1 - base);
  const nodes: SvgNode[] = [];
  for (const v of f.ticks) {
    const yy = Math.round(f.y(v)) + 0.5;
    nodes.push({ t: "line", x1: 0, y1: yy, x2: bx1, y2: yy, c: "viz-grid" });
  }
  // the off-chart notional, as numbers at the window's edges (the table lists each fold)
  if (win.above.n) nodes.push({ t: "text", x: base + 6, y: 14, s: `↑ ${usd(win.above.usd)}`, c: "t-lab" });
  if (win.below.n) nodes.push({ t: "text", x: base + 6, y: H - B - 5, s: `↓ ${usd(win.below.usd)}`, c: "t-lab" });
  const tickVals = phone ? [xt.ticks[0], xt.ticks[xt.ticks.length - 1]] : xt.ticks;
  tickVals.forEach((v, i) => {
    const x = bx(v);
    const label = axisUsd(v);
    const w = textWidth(label, 11);
    if (i > 0) nodes.push({ t: "line", x1: Math.round(x) + 0.5, y1: H - B, x2: Math.round(x) + 0.5, y2: H - B + 4, c: "viz-axis" });
    const a = i === 0 ? "start" : x + w / 2 > W ? "end" : "middle";
    nodes.push({ t: "text", x: r1(i === 0 ? base : x), y: H - 8, s: label, c: "t-tick", a });
  });
  nodes.push({ t: "line", x1: 0.5, y1: T - 4, x2: 0.5, y2: H - B, c: "viz-axis" });
  nodes.push({ t: "line", x1: 0, y1: f.markY, x2: bx1, y2: f.markY, c: "viz-ref" });

  const items: BandItem[] = win.bands.map((b) => {
    const yTop = f.y(b.lo + step);
    const yBot = f.y(b.lo);
    const band = yBot - yTop;
    const yc = (yTop + yBot) / 2;
    const thick = Math.max(2, Math.min(24, band - 2));
    const key = `b${b.lo}`;
    const lenL = b.longUsd > 0 ? Math.max(2, bx(b.longUsd) - base) : 0;
    const lenS = b.shortUsd > 0 ? Math.max(2, bx(b.shortUsd) - base) : 0;
    if (lenL && lenS) {
      nodes.push({ t: "rect", x: base, y: r1(yc - thick / 2), w: r1(lenL), h: r1(thick), c: "m-long", k: key });
      nodes.push({ t: "path", d: barPath(base + lenL + 2, yc, lenS, thick, 1), c: "m-short", k: key });
    } else if (lenL) nodes.push({ t: "path", d: barPath(base, yc, lenL, thick, 1), c: "m-long", k: key });
    else nodes.push({ t: "path", d: barPath(base, yc, lenS, thick, 1), c: "m-short", k: key });
    return { b, key, yc, band, thick, end: base + lenL + (lenL && lenS ? 2 : 0) + lenS };
  });
  const bars: Box[] = items.map((it) => ({ x: base, y: it.yc - it.thick / 2, w: it.end - base, h: it.thick }));
  // the bands the tiles and How to read this name (nearest and biggest of each side) first, then the largest
  const named = new Set(Object.values(liqNamedBands(input)).flatMap((b) => (b ? [b.lo] : [])));
  const labelled = labelBands(items.map((it) => it.b), named);
  const labels = placeLabels(
    items
      .filter((it) => labelled.has(it.b.lo))
      .map((it) => {
        const s = usd(it.b.longUsd + it.b.shortUsd);
        const priority = (named.has(it.b.lo) ? 1e15 : 0) + it.b.longUsd + it.b.shortUsd;
        return { x: it.end + 6, y: it.yc - 7, w: textWidth(s, 12), h: 14, priority, it, s };
      })
      // any other label whose digits would come within 1.5 px of a neighbouring bar is left out (its value is in the
      // tooltip and the table)
      .filter((l) => named.has(l.it.b.lo) || !bars.some((bar, j) => items[j] !== l.it && boxesMeet({ x: l.x, y: l.it.yc - 5, w: l.w, h: 9 }, bar, 1.5))),
    LABELS_PER_SIDE * 2,
    1,
  );
  for (const l of labels) nodes.push({ t: "text", x: r1(l.x), y: r1(l.it.yc + 4), s: l.s, c: "t-lab", k: l.it.key });
  if (!items.length) {
    const msg = W - base >= 170 ? "No liquidation levels" : "None here";
    nodes.push({ t: "text", x: r1((base + bx1) / 2), y: clearOfMark((T + f.y1) / 2, f.markY), s: msg, c: "t-empty halo", a: "middle" });
  }

  const cum = cumulative(win.bands, mark, step);
  const order = [...items].sort((a, b) => a.yc - b.yc);
  const hits: Hit[] = order.map((it, i) => {
    const half = Math.max(12, it.band / 2);
    let top = it.yc - half;
    let bot = it.yc + half;
    if (i > 0) top = Math.max(top, (order[i - 1].yc + it.yc) / 2);
    if (i < order.length - 1) bot = Math.min(bot, (it.yc + order[i + 1].yc) / 2);
    return { key: it.key, x: 0, y: r1(top), w: W, h: r1(bot - top), cx: r1(Math.min(it.end, bx1)), cy: r1(it.yc), tip: bandTip(it.b, ladder, cum, phone) };
  });
  return { w: W, h: H, nodes, hits, hitMode: "y", reach: 12 };
}

/**
 * The bands that get a value label (by their low price): the `named` ones (the nearest and biggest of each side, at
 * most 2 per side), then the largest of each side by that side's notional, up to 3 per side.
 */
export function labelBands(bands: LadderBand[], named: Set<number> = new Set()): Set<number> {
  const out = new Set<number>();
  for (const side of ["shortUsd", "longUsd"] as const) {
    const ranked = bands.filter((b) => b[side] > 0).sort((a, b) => b[side] - a[side] || a.lo - b.lo);
    const mine = ranked.filter((b) => named.has(b.lo));
    for (const b of mine) out.add(b.lo);
    let n = mine.length;
    for (const b of ranked) {
      if (n >= LABELS_PER_SIDE) break;
      if (!named.has(b.lo)) {
        out.add(b.lo);
        n++;
      }
    }
  }
  return out;
}

function bandTip(b: LadderBand, l: Ladder, cum: ReturnType<typeof cumulative>, phone: boolean): Tip {
  const { mark, step } = l;
  const range = bandText(b.lo, step);
  const pcts = `${pctFrom(b.lo, mark)} to ${pctFrom(b.lo + step, mark)}`;
  const rows: Tip["rows"] = [];
  if (b.longUsd > 0) rows.push({ key: "long", a: usd(b.longUsd), b: `Long, ${positions(b.longN)}` });
  if (b.shortUsd > 0) rows.push({ key: "short", a: usd(b.shortUsd), b: `Short, ${positions(b.shortN)}` });
  if (b.longN + b.shortN > 1) rows.push({ a: usd(b.largestUsd), b: "Largest position" });
  const cs = cum.short.get(b.lo);
  const cl = cum.long.get(b.lo);
  if (cs !== undefined) rows.push({ a: usd(cs), b: `Shorts from the mark up to ${axisNum(b.lo + step, step)}` });
  if (cl !== undefined) rows.push({ a: usd(cl), b: `Longs from the mark down to ${axisNum(b.lo, step)}` });
  return {
    value: usd(b.longUsd + b.shortUsd),
    name: phone ? `${range} (${pcts})` : `Liquidated between ${axisNum(b.lo, step)} and ${axisNum(b.lo + step, step)} (${pcts} from the mark)`,
    rows,
  };
}

// ------------------------------------------------------------------------------------------------------------------
// Numbers around the figures: the stat tiles, the svg summary, How to read this, the table. No sentence is shown by
// default: the tiles are numbers, everything else is in the info and table disclosures.

/** A side's notional in a band (the side's own bars). */
const sideUsd = (b: LadderBand, side: "long" | "short") => (side === "long" ? b.longUsd : b.shortUsd);

/**
 * A band large enough to name: its side's notional is at least 10% of that side's biggest band in the window, so a
 * dust band that happens to sit close is never read as where the liquidations are.
 */
export const NEAR_FLOOR = 0.1;

/**
 * The bands the tiles name, all inside the chart's window: the nearest short band at or above the mark and the nearest
 * long band below it (each past the size floor, NEAR_FLOOR), and the biggest of each side (by that side's notional).
 */
export function liqNamedBands(input: LiqCoinInput): { nearShort?: LadderBand; nearLong?: LadderBand; bigShort?: LadderBand; bigLong?: LadderBand } {
  const { ladder: L, window: win } = input;
  const { mark, step } = L;
  const shorts = win.bands.filter((b) => b.shortN > 0 && b.lo + step > mark);
  const longs = win.bands.filter((b) => b.longN > 0 && b.lo < mark);
  const bigShort = [...shorts].sort((a, b) => b.shortUsd - a.shortUsd || a.lo - b.lo)[0];
  const bigLong = [...longs].sort((a, b) => b.longUsd - a.longUsd || b.lo - a.lo)[0];
  const floor = (side: "long" | "short", big?: LadderBand) => (b: LadderBand) => !!big && sideUsd(b, side) >= NEAR_FLOOR * sideUsd(big, side);
  const nearShort = shorts.filter(floor("short", bigShort)).sort((a, b) => a.lo - b.lo)[0];
  const nearLong = longs.filter(floor("long", bigLong)).sort((a, b) => b.lo - a.lo)[0];
  return { nearShort, nearLong, bigShort, bigLong };
}

/** A price in a tile or the summary: "$70K" from 10,000 up, else "$2,050". */
function shortPrice(v: number, step: number): string {
  return v >= 10_000 ? axisUsd(v) : `$${axisNum(v, step)}`;
}

/**
 * One side's nearest liquidations: the band, its near edge (the price where it starts, seen from the mark) and that
 * edge's signed distance from the mark (a fraction, + above for shorts, - below for longs); when the side has nothing
 * in the window, where the window stops (`beyond`: aboveFrom or belowTo); null when no position of that side has a
 * liquidation price.
 */
export type LiqNearest = { band: LadderBand; edge: number; d: number } | { beyond: number } | null;

/** The nearest band past the size floor on each side of the mark (the tiles and the svg summary read the same two). */
export function liqNearest(input: LiqCoinInput): { short: LiqNearest; long: LiqNearest } {
  const { ladder: L, window: win } = input;
  const { mark, step } = L;
  const { nearShort, nearLong } = liqNamedBands(input);
  const anyShort = L.bands.some((b) => b.shortN > 0 && b.lo + step > mark) || L.farAbove.shortN > 0;
  const anyLong = L.bands.some((b) => b.longN > 0 && b.lo < mark) || L.farBelow.longN > 0;
  const sEdge = nearShort ? Math.max(nearShort.lo, mark) : 0;
  const lEdge = nearLong ? Math.min(nearLong.lo + step, mark) : 0;
  return {
    short: nearShort ? { band: nearShort, edge: sEdge, d: sEdge / mark - 1 } : anyShort ? { beyond: win.aboveFrom } : null,
    long: nearLong ? { band: nearLong, edge: lEdge, d: lEdge / mark - 1 } : anyLong ? { beyond: win.belowTo } : null,
  };
}

/**
 * The stat tiles over the chart, for the selected coin: the price now, then the nearest sizeable band on each side
 * (its near edge, "$60K", with a chip for how far that is from the price, coloured by side: shorts coral, longs teal).
 * The two side tiles carry the side's colour dot, the chart's only key. A side with nothing in the window reads where
 * the window stops ("Above $110"); a side with no liquidation price at all reads "None".
 */
export function liqTiles(input: LiqCoinInput): Tile[] {
  const { ladder: L, coin } = input;
  const near = liqNearest(input);
  const side = (label: string, key: "long" | "short", n: LiqNearest, beyond: string): Tile => {
    if (!n) return { label, key, value: "None" };
    if ("beyond" in n) return { label, key, value: `${beyond} ${shortPrice(n.beyond, L.step)}` };
    return { label, key, value: shortPrice(n.edge, L.step), delta: { text: signedPct(n.d, 0), dir: key } };
  };
  return [{ label: `${coin} price`, value: usdPrice(L.mark) }, side("Nearest shorts", "short", near.short, "Above"), side("Nearest longs", "long", near.long, "Below")];
}

/**
 * The ladder figure's svg summary (its <desc>, never shown): "Nearest BTC liquidations: shorts from $60K (+1%), longs
 * from $44K (-26%)." The same numbers as the tiles.
 */
export function liqAnswer(input: LiqCoinInput): string {
  const { ladder: L, coin } = input;
  const near = liqNearest(input);
  const part = (side: "short" | "long", n: LiqNearest) => {
    if (!n) return `no ${side} has a liquidation price`;
    if ("beyond" in n) return `no ${side}s until ${side === "short" ? "above" : "below"} ${shortPrice(n.beyond, L.step)}`;
    return `${side}s from ${shortPrice(n.edge, L.step)} (${signedPct(n.d, 0)})`;
  };
  return `Nearest ${coin} liquidations: ${part("short", near.short)}, ${part("long", near.long)}.`;
}

/** "$91.6M · 11 positions" (one side's total in How to read this). */
export function liqSideWords(l: Ladder, side: "long" | "short"): Words {
  const s = l[side];
  if (!s.n) return [{ t: "none" }];
  return [{ t: usd(s.usd), b: true }, { t: ` · ${positions(s.n)}` }];
}

/**
 * What the window leaves out, one line in How to read this ("Off chart"): "↑ $153M · ↓ $45.0M", the same two numbers
 * as the ladder's edges; "none" when the window holds every band.
 */
export function liqOffChart(input: LiqCoinInput): string {
  const { window: w } = input;
  const out: string[] = [];
  if (w.above.n) out.push(`↑ ${usd(w.above.usd)}`);
  if (w.below.n) out.push(`↓ ${usd(w.below.usd)}`);
  return out.length ? out.join(" · ") : "none";
}

const heldBy = (a: LiqCoinInput["accounts"]) => (a.answered < a.queried ? `${num(a.answered)} of ${num(a.queried)}` : num(a.queried));

/**
 * "How to read this" (the info icon; it opens under the plot): data lines only. Each side's total, the biggest band of
 * each side, what the window leaves out, positions without a liquidation price, the band size and the accounts read.
 */
export function liqHow(input: LiqCoinInput): { dt: string; dd: Words }[] {
  const { ladder: L, window: w } = input;
  const { bigShort, bigLong } = liqNamedBands(input);
  const share = Math.round((L.step / L.mark) * 1000) / 10;
  const out: { dt: string; dd: Words }[] = [
    { dt: "Longs", dd: liqSideWords(L, "long") },
    { dt: "Shorts", dd: liqSideWords(L, "short") },
  ];
  if (bigShort) out.push({ dt: "Biggest shorts", dd: [{ t: shortPrice(bigShort.lo, L.step), b: true }, { t: ` · ${usd(bigShort.shortUsd)}` }] });
  if (bigLong) out.push({ dt: "Biggest longs", dd: [{ t: shortPrice(bigLong.lo + L.step, L.step), b: true }, { t: ` · ${usd(bigLong.longUsd)}` }] });
  out.push({ dt: "Off chart", dd: [{ t: liqOffChart(input) }] });
  if (w.none.n) out.push({ dt: "No liquidation price", dd: [{ t: usd(w.none.usd), b: true }, { t: ` · ${positions(w.none.n)}` }] });
  out.push(
    { dt: "Band", dd: [{ t: `$${axisNum(L.step, L.step)}`, b: true }, { t: ` · ${share}% of price` }] },
    { dt: "Accounts", dd: [{ t: heldBy(input.accounts), b: true }, { t: " largest, active in 30 days" }] },
  );
  return out;
}

export const LIQ_TABLE_COLUMNS = [
  { label: "Band" },
  { label: "Side" },
  { label: "Notional", numeric: true },
  { label: "Positions", numeric: true },
  { label: "Cumulative", numeric: true },
];

const foldSide = (f: LadderFold) => (f.longN && f.shortN ? "Both" : f.shortN ? "Short" : "Long");

/** The table view: every band in the window (shorts first within a band), then the folds. Highest price first. */
export function liqTable(input: LiqCoinInput): string[][] {
  const { ladder: L, window: w } = input;
  const { mark, step } = L;
  const cum = cumulative(w.bands, mark, step);
  const rows: string[][] = [];
  if (w.above.n) rows.push([`Above ${axisNum(w.aboveFrom, step)}`, foldSide(w.above), usd(w.above.usd), num(w.above.n), ""]);
  for (const b of [...w.bands].sort((a, c) => c.lo - a.lo)) {
    const cs = cum.short.get(b.lo);
    const cl = cum.long.get(b.lo);
    if (b.shortN) rows.push([bandText(b.lo, step), "Short", usd(b.shortUsd), num(b.shortN), cs === undefined ? "" : usd(cs)]);
    if (b.longN) rows.push([bandText(b.lo, step), "Long", usd(b.longUsd), num(b.longN), cl === undefined ? "" : usd(cl)]);
  }
  if (w.below.n) rows.push([`Below ${axisNum(w.belowTo, step)}`, foldSide(w.below), usd(w.below.usd), num(w.below.n), ""]);
  if (w.none.n) rows.push(["None", foldSide(w.none), usd(w.none.usd), num(w.none.n), ""]);
  return rows;
}

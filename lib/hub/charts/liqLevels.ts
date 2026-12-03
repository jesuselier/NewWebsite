// Liquidation levels, with the 30-day price path on the same price axis (BUILD-SPEC 7.1).
// Pure layout (BUILD-SPEC section 5): data and a width in, ChartModels out (lib/hub/viz/model.ts): plain numbers and
// strings, the answer sentence, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
//
// The chart is TWO figures side by side that share one price (y) scale: the price figure on the left (the y axis, the
// mark's axis tag and the 4h closes; a crosshair that snaps to each close) and the ladder figure on the right (whale
// notional per price band; the nearest band within 12 px is hit). Two figures, because the two halves are read
// differently (a time series and a set of bands): each has its own hover rule, keyboard stop and tooltip. Their widths
// come from one CSS split (charts-whales.css, liqSplit below), and both use the same height and y scale, so the grid,
// the mark line and the bands line up across the pair.
import { PATH_STEP, type LadderWindow } from "../liquidation.ts";
import { compactUsd, num, price, signedCompactUsd, signedPct, utcDay, utcTime } from "../format.ts";
import type { Ladder, LadderBand, LadderFold, LiqCoin, PathPoint } from "../types";
import type { ChartModel, Hit, SvgNode, Tip } from "../viz/model";
import { barPath, linePath, placeLabels, r1, textWidth } from "../viz/marks.ts";
import { DAY, axisNum, axisUsd, linTicks, niceStep } from "../viz/scale.ts";

/** Text with some parts set as numbers (`b`: rendered as <b class="num">, tabular mono, text colour). */
export type Words = { t: string; b?: boolean }[];
export const wordsText = (w: Words): string => w.map((p) => p.t).join("");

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

type Geo = { H: number; T: number; yAx: number; gap: number; val: number; labels: number; split: number };
// H: figure height. T: room above the plot for the axis captions (two lines on phones). yAx: the y axis column. gap:
// air between the price path and the ladder (part of the price figure). val: room right of the longest bar for its
// value. labels: value labels at most. split: the price figure's share of the row (58.9% leaves 55% of the plot space
// to the price path at a 1,000 px row; half the row on a phone).
const DESK: Geo = { H: 420, T: 26, yAx: 62, gap: 24, val: 58, labels: 8, split: 0.589 };
const PHONE: Geo = { H: 380, T: 40, yAx: 50, gap: 12, val: 50, labels: 6, split: 0.5 };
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
/** Caption text in t-cap: 11px mono with .06em letter spacing. */
const capWidth = (s: string) => Math.ceil(Array.from(s).length * 11 * 0.66);
const pickFit = (options: string[], room: number) => options.find((s) => capWidth(s) <= room) ?? options[options.length - 1];
const pctFrom = (v: number, mark: number) => signedPct(v / mark - 1, 0);

/** "70,000 to 72,000" for the band [lo, lo + step). */
export function bandText(lo: number, step: number): string {
  return `${axisNum(lo, step)} to ${axisNum(lo + step, step)}`;
}

/** The shared price scale: window to [T, H - B], 7 gridlines of a round step, and the mark's y. */
function frame(input: LiqCoinInput, g: Geo) {
  const { lo, hi } = input.window;
  const y0 = g.T;
  const y1 = g.H - B;
  const span = hi - lo || 1;
  const y = (v: number) => y0 + ((hi - v) / span) * (y1 - y0);
  const tickStep = niceStep(span / 7);
  const ticks: number[] = [];
  for (let k = Math.ceil(lo / tickStep - 1e-9); k * tickStep <= hi + tickStep * 1e-9; k++) ticks.push(Number((k * tickStep).toPrecision(12)));
  return { y, y0, y1, ticks, tickStep, markY: Math.round(y(input.ladder.mark)) + 0.5 };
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
 * The left figure at `width`: the y axis (price), the 30-day path of 4h closes (1.5px price line, end dot), the mark
 * line with its axis tag, date ticks (weekly back from the last day, at most 5; 2 on phones). Hits: one per close ("x" mode, a
 * crosshair snaps to it). Without closes the plot says "Price path unavailable" and keeps the axis for the ladder.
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
    // a label that would touch the mark's axis tag gives way to it
    if (Math.abs(yy - f.markY) > 16) nodes.push({ t: "text", x: g.yAx - 10, y: yy + 4, s: axisNum(v, f.tickStep), c: "t-tick", a: "end" });
  }
  // the caption: one line on desktop; two on phones, level with the ladder's two
  const priceCap = phone
    ? ["PRICE, USD", pickFit(["LAST 30 DAYS", "30 DAYS"], px1 - px0 + g.gap)]
    : [pickFit(["PRICE IN USD, 30 DAYS, 4H CLOSES", "PRICE IN USD, 30 DAYS", "USD, 30 DAYS", "USD, 30D"], px1 - px0 + g.gap)];
  priceCap.forEach((s, i) => nodes.push({ t: "text", x: px0, y: 12 + i * 14, s, c: "t-cap" }));
  nodes.push({ t: "line", x1: px0, y1: f.markY, x2: W, y2: f.markY, c: "viz-ref" });

  const points = input.closes ?? [];
  const real = points.filter((p): p is PathPoint => p !== null);
  const hits: Hit[] = [];
  if (real.length >= 2) {
    const t0 = real[0][0];
    const t1 = real[real.length - 1][0];
    const px = (t: number) => px0 + ((t - t0) / (t1 - t0 || 1)) * (px1 - px0);
    // date ticks: weekly back from the last day, kept from the right while they do not collide (gap 10 px)
    const lastDay = Math.floor(t1 / DAY) * DAY;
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
    nodes.push({ t: "path", d: linePath(points.map((p) => (p ? [px(p[0]), f.y(p[1])] : null))), c: "viz-price" });
    const last = real[real.length - 1];
    nodes.push({ t: "circle", cx: r1(px(last[0])), cy: r1(f.y(last[1])), r: 4, c: "m-price ring2" });
    const slot = (px1 - px0) / Math.max(1, real.length - 1);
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
        h: H - B - T + 4,
        cx,
        cy,
        dots: [{ x: cx, y: cy }],
        tip: { value: price(v), name: when, rows: [{ a: signedPct(v / mark - 1, 1), b: "vs the mark now" }] },
      });
    });
  } else {
    const cx = (px0 + px1) / 2;
    const cy = clearOfMark((T + H - B) / 2, f.markY);
    if (px1 - px0 >= 170) nodes.push({ t: "text", x: cx, y: cy, s: "Price path unavailable", c: "t-empty halo", a: "middle" });
    else {
      nodes.push({ t: "text", x: cx, y: cy - 9, s: "Price path", c: "t-empty halo", a: "middle" });
      nodes.push({ t: "text", x: cx, y: cy + 9, s: "unavailable", c: "t-empty halo", a: "middle" });
    }
  }
  // the mark's axis tag, on top of the path
  const tag = price(mark);
  const tw = textWidth(tag, 11) + 12;
  nodes.push({
    t: "g",
    c: "tag",
    kids: [
      { t: "rect", x: g.yAx - 4 - tw, y: f.markY - 10, w: tw, h: 19, rx: 6, c: "" },
      { t: "text", x: g.yAx - 10, y: f.markY + 3.5, s: tag, c: "", a: "end" },
    ],
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: T - 4, y1: H - B } };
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
 * the mark line; a notional axis at the bottom ($0 to a round top; only the ends on phones); value labels on up to 8
 * bars (6 on phones), the named bands first, never colliding with each other or a neighbouring bar; the "Shorts" and
 * "Longs" keys beside the mark line (the chart's legend). Hits: one per band, top to bottom ("y" mode, reach 12 px).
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
  // the caption says what a bar is in plain words; it may run into the panel's padding on the right (12 px). Phones
  // take two short lines (their plot starts lower to make room).
  const s = `$${axisNum(step, step)}`;
  const ladderCap = phone
    ? ["$ LIQUIDATED IF", "PRICE GETS HERE"]
    : [pickFit([`WHALE POSITIONS LIQUIDATED AT EACH PRICE (${s} BANDS)`, `$ LIQUIDATED AT EACH PRICE (${s} BANDS)`, "$ LIQUIDATED IF PRICE GETS HERE", "$ LIQUIDATED HERE"], W - base + 12)];
  ladderCap.forEach((c, i) => nodes.push({ t: "text", x: base, y: 12 + i * 14, s: c, c: "t-cap" }));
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
  // the bands the answer line names (nearest and biggest on each side) are labelled first, then the rest by size. On
  // phones, where a band is about 10 px tall, a label whose digits would sit within 2.5 px of a neighbouring bar is
  // left out (its value is in the tooltip and the table).
  const named = new Set(namedBands(input).map((b) => b.lo));
  const labels = placeLabels(
    items
      .map((it) => {
        const s = usd(it.b.longUsd + it.b.shortUsd);
        const size = it.b.longUsd + it.b.shortUsd;
        return { x: it.end + 6, y: it.yc - 7, w: textWidth(s, 12), h: 14, priority: (named.has(it.b.lo) ? 1e15 : 0) + size, it, s };
      })
      .filter((l) => !phone || named.has(l.it.b.lo) || !bars.some((bar, j) => items[j] !== l.it && boxesMeet({ x: l.x, y: l.it.yc - 5, w: l.w, h: 9 }, bar, 2.5))),
    g.labels,
    1,
  );
  for (const l of labels) nodes.push({ t: "text", x: r1(l.x), y: r1(l.it.yc + 4), s: l.s, c: "t-lab", k: l.it.key });
  // the side keys: "Shorts" above the mark line and "Longs" under it, each with a swatch that mirrors its bars, in the
  // first free spot nearest the line (clear of every bar and value label), so the chart names its own two colours
  const taken: Box[] = [...bars, ...labels.map((l) => ({ x: l.x, y: l.it.yc - 7, w: l.w, h: 14 }))];
  const keyX0 = base + 6;
  for (const side of ["short", "long"] as const) {
    if (!items.some((it) => (side === "short" ? it.b.shortN : it.b.longN) > 0)) continue;
    const word = side === "short" ? "Shorts" : "Longs";
    const kw = 13 + textWidth(word, 12);
    const xs = [keyX0, bx1 - kw];
    const up = side === "short";
    // box tops from the mark outward: above the line for shorts, under it for longs, inside the plot
    const start = up ? f.markY - 6 - 14 : f.markY + 6;
    const stop = up ? T : H - B - 14;
    let spot: Box | null = null;
    for (let y = start; up ? y >= stop : y <= stop; y += up ? -2 : 2) {
      for (const x of xs) {
        const box = { x, y, w: kw, h: 14 };
        if (!taken.some((t) => boxesMeet(box, t, 5))) {
          spot = box;
          break;
        }
      }
      if (spot) break;
    }
    if (!spot) continue;
    taken.push(spot);
    nodes.push({ t: "rect", x: r1(spot.x), y: r1(spot.y + 3), w: 8, h: 8, rx: 1.5, c: side === "short" ? "m-short" : "m-long" });
    nodes.push({ t: "text", x: r1(spot.x + 13), y: r1(spot.y + 11), s: word, c: "t-key halo" });
  }
  if (!items.length) {
    const msg = W - base >= 300 ? "No whale liquidation levels in this range" : "None in this range";
    nodes.push({ t: "text", x: r1((base + bx1) / 2), y: clearOfMark((T + H - B) / 2, f.markY), s: msg, c: "t-empty halo", a: "middle" });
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
// Words around the figures: the answer line, the two side summaries, the ledger, the footnote, the table.

/** "$70,000 to $72,000" for the band [lo, lo + step) (the answer line names prices in dollars). */
function bandUsd(lo: number, step: number): string {
  return `$${axisNum(lo, step)} to $${axisNum(lo + step, step)}`;
}

/**
 * The bands the answer line names, all inside the chart's window: the nearest short band at or above the mark, the
 * nearest long band below it, and the biggest of each side (by that side's notional). The ladder labels these first.
 */
export function liqNamedBands(input: LiqCoinInput): { nearShort?: LadderBand; nearLong?: LadderBand; bigShort?: LadderBand; bigLong?: LadderBand } {
  const { ladder: L, window: win } = input;
  const { mark, step } = L;
  const shorts = win.bands.filter((b) => b.shortN > 0 && b.lo + step > mark);
  const longs = win.bands.filter((b) => b.longN > 0 && b.lo < mark);
  const nearShort = [...shorts].sort((a, b) => a.lo - b.lo)[0];
  const nearLong = [...longs].sort((a, b) => b.lo - a.lo)[0];
  const bigShort = [...shorts].sort((a, b) => b.shortUsd - a.shortUsd || a.lo - b.lo)[0];
  const bigLong = [...longs].sort((a, b) => b.longUsd - a.longUsd || b.lo - a.lo)[0];
  return { nearShort, nearLong, bigShort, bigLong };
}

function namedBands(input: LiqCoinInput): LadderBand[] {
  const n = liqNamedBands(input);
  return [n.nearShort, n.nearLong, n.bigShort, n.bigLong].filter((b): b is LadderBand => b !== undefined);
}

/** A price in the answer line: "$70K" from 10,000 up (short enough to keep a range on one line), else "$2,050". */
function answerPrice(v: number, step: number): string {
  return v >= 10_000 ? axisUsd(v) : `$${axisNum(v, step)}`;
}

/** "$70K to $72K" for the band [lo, lo + step), with no-break spaces: a range never wraps across lines. */
function answerRange(lo: number, step: number): string {
  return `${answerPrice(lo, step)} to ${answerPrice(lo + step, step)}`;
}

/**
 * The answer line, one sentence (the chart leads, the words are few): the nearest band on each side and how far its
 * near edge is from the mark. "Nearest BTC liquidations: shorts at $70K to $72K (+17%), longs at $42K to $44K
 * (-26%)." Only the nearer of the two ranges is emphasised (one highlighted figure). The mark is on the axis tag; each
 * side's totals and its biggest band (so a small band that happens to sit close is never read as the main pile) are in
 * "How to read this" (liqHow), under the plot.
 */
export function liqAnswerWords(input: LiqCoinInput): Words {
  const { ladder: L, window: win, coin } = input;
  const { mark, step } = L;
  const { nearShort, nearLong } = liqNamedBands(input);
  const anyShort = L.bands.some((b) => b.shortN > 0 && b.lo + step > mark) || L.farAbove.shortN > 0;
  const anyLong = L.bands.some((b) => b.longN > 0 && b.lo < mark) || L.farBelow.longN > 0;
  const dShort = nearShort ? Math.max(0, nearShort.lo / mark - 1) : Infinity;
  const dLong = nearLong ? Math.max(0, 1 - (nearLong.lo + step) / mark) : Infinity;
  const out: Words = [{ t: `Nearest ${coin} liquidations: ` }];
  if (nearShort) {
    out.push({ t: "shorts at " }, { t: answerRange(nearShort.lo, step), b: dShort <= dLong });
    out.push({ t: ` (${signedPct(dShort, 0)})` });
  } else if (anyShort) {
    out.push({ t: `no shorts until above ${answerPrice(win.aboveFrom, step)}` });
  } else out.push({ t: "no short has a liquidation price" });
  out.push({ t: ", " });
  if (nearLong) {
    out.push({ t: "longs at " }, { t: answerRange(nearLong.lo, step), b: dLong < dShort });
    out.push({ t: ` (${signedPct(dLong ? -dLong : 0, 0)})` });
  } else if (anyLong) {
    out.push({ t: `no longs until below ${answerPrice(win.belowTo, step)}` });
  } else out.push({ t: "no long has a liquidation price" });
  out.push({ t: "." });
  return out;
}

export function liqAnswer(input: LiqCoinInput): string {
  return wordsText(liqAnswerWords(input));
}

/** "$91.6M in 11 positions, average entry 64,680, unrealized PnL -$7.63M" (after the bold side word). */
export function liqSideWords(l: Ladder, side: "long" | "short"): Words {
  const s = l[side];
  if (!s.n) return [{ t: "no positions" }];
  return [
    { t: usd(s.usd), b: true },
    { t: ` in ${positions(s.n)}, average entry ` },
    { t: s.avgEntry === null ? "n/a" : price(s.avgEntry), b: true },
    { t: ", unrealized PnL " },
    { t: signedCompactUsd(s.upnl), b: true },
  ];
}

/** "shorts", "longs" or "positions" (both sides) for what a fold holds. */
const foldWho = (f: LadderFold) => (f.longN && f.shortN ? "positions" : f.shortN ? "shorts" : "longs");

/**
 * What the window leaves out, in one line under the plot (no emphasis: the answer above holds the view's one figure).
 * "Off the chart: $153M of shorts above 90,000 and $45.0M of longs below 28,000; 6 positions ($12.5M) have no
 * liquidation price." Each fold's count, sides and distance from the mark are in the table view.
 */
export function liqOffChart(input: LiqCoinInput): string {
  const { ladder: L, window: w } = input;
  const { step } = L;
  const out: string[] = [];
  if (w.above.n) out.push(`${usd(w.above.usd)} of ${foldWho(w.above)} above ${axisNum(w.aboveFrom, step)}`);
  if (w.below.n) out.push(`${usd(w.below.usd)} of ${foldWho(w.below)} below ${axisNum(w.belowTo, step)}`);
  const none = w.none.n ? `${positions(w.none.n)} (${usd(w.none.usd)}) ${w.none.n === 1 ? "has" : "have"} no liquidation price` : "";
  if (!out.length) return none ? `Every position with a liquidation price is on the chart; ${none}.` : "Every position is on the chart.";
  return `Off the chart: ${out.join(" and ")}${none ? `; ${none}` : ""}.`;
}

const heldBy = (a: LiqCoinInput["accounts"]) => (a.answered < a.queried ? `${num(a.answered)} of the ${num(a.queried)}` : `the ${num(a.queried)}`);

/**
 * "How to read this", the disclosure under the plot: each side's totals with its biggest band on the chart, what a
 * liquidation and a bar are (with the band width), and what is counted with the price source. Everything that used to
 * sit above the chart, relocated.
 */
export function liqHow(input: LiqCoinInput): { dt: string; dd: Words }[] {
  const { ladder: L, coin } = input;
  const { bigShort, bigLong } = liqNamedBands(input);
  const real = (input.closes ?? []).filter((p): p is PathPoint => p !== null);
  const share = Math.round((L.step / L.mark) * 1000) / 10;
  const side = (s: "long" | "short", big: LadderBand | undefined): Words => {
    if (!L[s].n) return [{ t: "No positions." }];
    const out: Words = [...liqSideWords(L, s), { t: "." }];
    if (big) out.push({ t: " Biggest band on the chart: " }, { t: bandUsd(big.lo, L.step), b: true }, { t: " (" }, { t: usd(s === "long" ? big.longUsd : big.shortUsd), b: true }, { t: ")." });
    return out;
  };
  const priceLine =
    real.length >= 2 ? `Price: Hyperliquid 4h candles, ${utcDay(real[0][0])} to ${utcDay(real[real.length - 1][0])}.` : "The price path is unavailable right now.";
  return [
    { dt: "Longs", dd: side("long", bigLong) },
    { dt: "Shorts", dd: side("short", bigShort) },
    {
      dt: "Liquidation",
      dd: [
        {
          t:
            "Hyperliquid force-closing a position when the account's margin can no longer cover its loss. A cross margin " +
            "position's liquidation price assumes the account's other positions stay where they are.",
        },
      ],
    },
    {
      dt: "Each bar",
      dd: [
        { t: `The notional (position size times price) that would be force-closed in one band of $${axisNum(L.step, L.step)} of price, about ${share}% ` },
        { t: "of the mark. The mark, the line across the chart with its price on the axis, is the price Hyperliquid values positions at now." },
      ],
    },
    {
      dt: "Counted",
      dd: [
        {
          t:
            `${plural(L.positions, `${coin} position`, `${coin} positions`)} held by ${heldBy(input.accounts)} largest Hyperliquid accounts ` +
            `that traded in the last 30 days (HLP excluded). ${priceLine}`,
        },
      ],
    },
    { dt: "Scope", dd: [{ t: LIQ_SCOPE }] },
  ];
}

/** What the whale section reads at all ("How to read this", Scope; the other whale panels say the same). */
export const LIQ_SCOPE = "Crypto perps on Hyperliquid's main market only: stock, index and commodity perps on builder-deployed markets are not read.";

export const LIQ_TABLE_COLUMNS = [
  { label: "Liquidation price" },
  { label: "Side" },
  { label: "Notional", numeric: true },
  { label: "Positions", numeric: true },
  { label: "From the mark, cumulative", numeric: true },
];

const foldSide = (f: LadderFold) => (f.longN && f.shortN ? "Long and short" : f.shortN ? "Short" : "Long");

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

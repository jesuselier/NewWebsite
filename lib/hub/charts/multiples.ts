// Largest subnets, 30 days: ten small multiples on one shared % scale (BUILD-SPEC 7.6).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the stat tiles' values, the hidden summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { num, sig, signedPct, utcDay, utcTime } from "../format.ts";
import { linear } from "../viz/scale.ts";
import { areaPath, linePath, r1 } from "../viz/marks.ts";
import type { HistoryChange, SubnetSeries } from "../btHistory";
import type { ChartModel, Hit, SvgNode } from "../viz/model";

/** Two frame points further apart than this (1.6 days) are a gap in a line. */
const GAP_MS = 1.6 * 86_400_000;

/** One panel's data: alpha prices in TAO on the shared frame (null: no reading), its label, 7D and 30D. */
export type MultipleSeries = SubnetSeries;

/** The shared scale of all ten panels (fractions, e.g. -0.3 to 0.2), its gridline step and the x span (ms). */
export type MultiplesScale = { lo: number; hi: number; step: number; t0: number; t1: number };

/** Each point as the change since the series' first reading (its own price on the first day it has one). */
export function relative(prices: (number | null)[]): (number | null)[] {
  const base = prices.find((p) => p !== null && p > 0);
  if (base === undefined || base === null) return prices.map(() => null);
  return prices.map((p) => (p !== null && p > 0 ? p / base - 1 : null));
}

/**
 * One % scale for all panels, so they compare: from the lowest to the highest change in any panel, rounded out to
 * whole 10%, always holding 0 (Dec 2: -30% to +30%: SN53 peaked at +23.9% and SN28 fell to -27.1%).
 * Gridlines every `step` (5, 10, 20 or 50%, at most two each side of 0: 20% on Dec 2).
 */
export function sharedScale(series: { prices: (number | null)[] }[], t: number[]): MultiplesScale {
  let lo = 0;
  let hi = 0;
  for (const s of series) {
    for (const v of relative(s.prices)) {
      if (v === null) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  // float noise (0.2000000001) never widens the scale by a whole step
  lo = Math.floor(lo * 10 + 1e-9) / 10;
  hi = Math.ceil(hi * 10 - 1e-9) / 10;
  if (lo === hi) {
    lo = -0.1;
    hi = 0.1;
  }
  lo = Number(lo.toFixed(1));
  hi = Number(hi.toFixed(1));
  // gridlines at whole 5, 10, 20 or 50% (never 25%), at most two on each side of 0
  const reach = Math.max(-lo, hi);
  let step = 0.05;
  for (const c of [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10]) {
    step = c;
    if (reach / c <= 2 + 1e-9) break;
  }
  return { lo, hi, step, t0: t.length ? t[0] : 0, t1: t.length ? t[t.length - 1] : 1 };
}

/** The gridline values of a scale, 0 left out (it is the axis). */
export function gridValues(scale: MultiplesScale): number[] {
  const out: number[] = [];
  for (let k = Math.ceil(scale.lo / scale.step - 1e-9); k * scale.step <= scale.hi + 1e-9; k++) {
    const v = Number((k * scale.step).toPrecision(12));
    if (v !== 0) out.push(v);
  }
  return out;
}

/** "+20%", "-20%" on the shared axis. */
function pctTick(v: number): string {
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.round(Math.abs(v) * 100)}%`;
}

/** "+17.8%", "-0.6%", "new", "n/a" (sign and colour only, no triangle). */
export function changeText(x: HistoryChange): string {
  if (x === "new") return "new";
  if (x === null || !Number.isFinite(x)) return "n/a";
  return signedPct(x, 1);
}

/** Below this cell width the panel is the phone variant (shorter). */
export const MULTIPLE_NARROW_W = 170;

export type MultipleInput = {
  series: MultipleSeries;
  /** The shared frame's times (ms), one per price. */
  t: number[];
  scale: MultiplesScale;
  /** First column of the grid: draws the gridline labels. */
  first: boolean;
  /** Last row of the grid: draws the two date labels (the other rows share them, so they are not repeated ten times). */
  bottom?: boolean;
};

/**
 * One panel: a baseline chart on the shared scale, the line teal above 0 and coral below (two clip paths), 10% washes,
 * a 1px zero axis and an end dot. Hits are the shared days, so every panel's crosshair moves together (synced through
 * the component); a day with no reading has no dot and says so.
 */
export function layoutMultiple(input: MultipleInput, width: number): ChartModel {
  const W = Math.max(100, Math.round(width));
  const { series, t, scale, first } = input;
  const bottom = input.bottom !== false;
  const H = (W < MULTIPLE_NARROW_W ? 78 : 96) - (bottom ? 0 : 12);
  const m = { l: first ? 36 : 2, r: 6, t: 8, b: bottom ? 18 : 6 };
  const X = linear(scale.t0, scale.t1, m.l, W - m.r);
  const Y = linear(scale.lo, scale.hi, H - m.b, m.t);
  const z = r1(Y(0));
  const pc = relative(series.prices);
  const nodes: SvgNode[] = [];
  for (const g of gridValues(scale)) {
    const gy = r1(Y(g));
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: "viz-grid" });
    if (first) nodes.push({ t: "text", x: m.l - 5, y: r1(gy + 4), s: pctTick(g), c: "t-tick sm-t", a: "end" });
  }
  if (first) nodes.push({ t: "text", x: m.l - 5, y: r1(z + 4), s: "0%", c: "t-tick sm-t", a: "end" });
  // a day the archive read could not answer is missing from the frame: two points more than 1.6 days apart are a gap
  // in the line (never bridged)
  const pts: ([number, number] | null)[] = [];
  pc.forEach((v, i) => {
    if (i > 0 && t[i] - t[i - 1] > GAP_MS) pts.push(null);
    pts.push(v === null ? null : [X(t[i]), Y(v)]);
  });
  const area = areaPath(pts, z);
  const line = linePath(pts);
  if (area) {
    nodes.push({ t: "g", clip: "up", kids: [{ t: "path", d: area, c: "w-long", k: "s" }] });
    nodes.push({ t: "g", clip: "dn", kids: [{ t: "path", d: area, c: "w-short", k: "s" }] });
  }
  nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: z, y2: z, c: "viz-axis" });
  if (line) {
    nodes.push({ t: "g", clip: "up", kids: [{ t: "path", d: line, c: "viz-line s-up", k: "s" }] });
    nodes.push({ t: "g", clip: "dn", kids: [{ t: "path", d: line, c: "viz-line s-down", k: "s" }] });
  }
  let lastI = -1;
  for (let i = pc.length - 1; i >= 0; i--) if (pc[i] !== null) {
    lastI = i;
    break;
  }
  if (lastI >= 0) {
    const v = pc[lastI] as number;
    nodes.push({ t: "circle", cx: r1(X(t[lastI])), cy: r1(Y(v)), r: 4, c: `${v >= 0 ? "m-up" : "m-down"} ring2`, k: "s" });
  }
  if (t.length && bottom) {
    nodes.push({ t: "text", x: m.l, y: H - 3, s: utcDay(t[0]), c: "t-tick sm-t" });
    nodes.push({ t: "text", x: W - m.r, y: H - 3, s: utcDay(t[t.length - 1]), c: "t-tick sm-t", a: "end" });
  }
  // one hit per shared day: from halfway to the previous day to halfway to the next
  const xs = t.map((ti) => X(ti));
  const since = t.length ? utcDay(t[0]) : "";
  const hits: Hit[] = t.map((ti, i) => {
    const left = i > 0 ? (xs[i - 1] + xs[i]) / 2 : m.l;
    const right = i < t.length - 1 ? (xs[i] + xs[i + 1]) / 2 : W - m.r;
    const v = pc[i];
    const p = series.prices[i];
    return {
      key: `t${i}`,
      x: r1(left),
      y: m.t,
      w: r1(Math.max(1, right - left)),
      h: H - m.b - m.t,
      cx: r1(xs[i]),
      cy: v === null ? z : r1(Y(v)),
      dots: v === null ? undefined : [{ x: r1(xs[i]), y: r1(Y(v)), c: v >= 0 ? "dot-up" : "dot-down" }],
      // short lines: the card must fit beside a 150 px panel (the panel itself and the headers name the subnet)
      tip:
        v === null || p === null
          ? { value: "No reading", name: utcTime(ti) }
          : {
              value: `${changeText(v)} vs ${since}`,
              name: utcTime(ti),
              rows: [{ key: v >= 0 ? "up" : "down", a: `${sig(p, 4)} TAO`, b: "price" }],
            },
    };
  });
  return {
    w: W,
    h: H,
    nodes,
    clips: [
      { id: "up", x: 0, y: 0, w: W, h: z },
      { id: "dn", x: 0, y: z, w: W, h: H - z },
    ],
    hits,
    hitMode: "x",
    crosshair: { y0: m.t, y1: H - m.b },
  };
}

/** A subnet on a stat tile: its number, name and 30-day change against TAO (a fraction). */
export type MultiplesPick = { netuid: number; name: string; ch30: number };

/**
 * The panel's stat tiles, plain values: of the subnets with a 30-day reading (`known` of `total`), how many rose against
 * TAO (`up`), their average 30-day change (`avg`), the best and the worst. avg, best and worst are null when none has a
 * reading from 30 days ago (the tiles show n/a). Dec 2: 2 of 10 up, best SN8 Vanta +17.8%, worst SN3 Teutonic -22.4%.
 */
export function multiplesTiles(series: MultipleSeries[]): {
  up: number;
  known: number;
  total: number;
  avg: number | null;
  best: MultiplesPick | null;
  worst: MultiplesPick | null;
} {
  const known = series.filter((s): s is MultipleSeries & { ch30: number } => typeof s.ch30 === "number");
  const pick = (s: MultipleSeries & { ch30: number }): MultiplesPick => ({ netuid: s.netuid, name: s.name, ch30: s.ch30 });
  return {
    up: known.filter((s) => s.ch30 > 0).length,
    known: known.length,
    total: series.length,
    avg: known.length ? known.reduce((sum, s) => sum + s.ch30, 0) / known.length : null,
    best: known.length ? pick(known.reduce((a, b) => (b.ch30 > a.ch30 ? b : a))) : null,
    worst: known.length ? pick(known.reduce((a, b) => (b.ch30 < a.ch30 ? b : a))) : null,
  };
}

/** The unit of the small multiples' shared scale: each line is the alpha price in TAO, drawn as its % change since the
 * first reading (the ticks are "+20%", "0%", "-20%"), so the unit names both (Dec 14, 2026; it said "Price in TAO"). */
export const MULTIPLES_UNIT = "Price in TAO, % change";

/**
 * The figure's hidden summary (its aria label, never shown), one sentence from the tiles' values: "2 of the 10 largest
 * subnets rose against TAO over 30 days; best SN8 Vanta +17.8%, worst SN3 Teutonic -22.4%."
 */
export function multiplesAnswer(series: MultipleSeries[]): string {
  const { up, known, best, worst } = multiplesTiles(series);
  if (!best || !worst) return "None of these subnets has a reading from 30 days ago.";
  const of = known === series.length ? `${series.length} largest subnets` : `${known} largest subnets with a 30-day reading`;
  return `${up} of the ${of} rose against TAO over 30 days; best SN${best.netuid} ${best.name} ${signedPct(best.ch30, 1)}, worst SN${worst.netuid} ${worst.name} ${signedPct(worst.ch30, 1)}.`;
}

/** The table view: one row per reading (time, block), one column per subnet (alpha price in TAO). */
export function multiplesTable(series: MultipleSeries[], t: number[], blocks: number[], live: boolean): string[][] {
  return t.map((ti, i) => [
    `${utcTime(ti)}${live && i === t.length - 1 ? ", live" : ""}`,
    num(blocks[i]),
    ...series.map((s) => (s.prices[i] === null ? "n/a" : sig(s.prices[i], 4))),
  ]);
}

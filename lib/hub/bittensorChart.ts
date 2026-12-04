// The subnet screener's detail chart (BUILD-SPEC 7.9, hub v3): one subnet's alpha price in TAO over 1D (a reading
// about every hour), 1W (about every 6 hours) or 1M (daily, the 30-day history plus the live snapshot). Pure layout
// (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts), plus the hidden summary and
// the rows of the text equivalent. Run-time imports only from the hub's pure modules, by .ts path.
//
// One series, so no legend: the row above names the subnet and the unit line says "Price in TAO". The line and its
// wash take the range's direction (teal when the last reading is above the first, coral below, as the small multiples
// and the TAO chart do), never gold. A missing reading is a gap in the line (never bridged): a stretch with no
// readings is a muted band labelled "No data" when it is wide enough, a reading with no neighbour is a dot, and the
// crosshair says "No reading" there.
import { sig, signedPct, utcDay, utcTime } from "./format.ts";
import { axisNum, linTicks, linear, tickCountFor, timeTicks, type TimeTick } from "./viz/scale.ts";
import { areaPath, linePath, r1, textWidth } from "./viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "./viz/model.ts";

export type PriceRange = "1d" | "1w" | "1m";

/** The spacing of a range's readings (ms): a step more than 1.6 times this is a gap. */
export const RANGE_SPACING: Record<PriceRange, number> = { "1d": 3_600_000, "1w": 21_600_000, "1m": 86_400_000 };

/** What the chart draws: times (ms, ascending) and prices in TAO (null: no reading), one per time. */
export type PriceInput = { t: number[]; p: (number | null)[]; range: PriceRange };

export const PRICE_UNIT = "Price in TAO";

const HOUR = 3_600_000;

/** Hour ticks for the 1D range: every 1, 2, 3, 4, 6 or 12 hours on the UTC clock ("06:00"; midnight reads "Dec 3"). */
export function hourTicks(t0: number, t1: number, maxCount: number): TimeTick[] {
  if (!(t1 > t0)) return [];
  for (const k of [1, 2, 3, 4, 6, 12]) {
    const out: TimeTick[] = [];
    for (let t = Math.ceil(t0 / (k * HOUR)) * k * HOUR; t <= t1; t += k * HOUR) {
      const d = new Date(t);
      const h = d.getUTCHours();
      out.push({ t, label: h === 0 ? utcDay(t) : `${String(h).padStart(2, "0")}:00` });
    }
    if (out.length <= Math.max(1, maxCount)) return out;
  }
  return [];
}

/** The points that have a price, as indexes. */
function readings(input: PriceInput): number[] {
  const out: number[] = [];
  input.p.forEach((p, i) => {
    if (p !== null && Number.isFinite(p) && p > 0 && Number.isFinite(input.t[i])) out.push(i);
  });
  return out;
}

/**
 * The chart at a width: a price axis on the right (round steps), time ticks under the plot, the line with gaps, an end
 * dot, and one crosshair hit per time (the tooltip: price, time, change since the range's first reading).
 */
export function layoutSubnetPrice(input: PriceInput, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const H = W < 480 ? 200 : 240;
  const idx = readings(input);
  if (!idx.length) return emptyModel(W, H, "No readings");
  const { t, p } = input;
  const vals = idx.map((i) => p[i] as number);
  const yt = linTicks(Math.min(...vals), Math.max(...vals), tickCountFor(H - 40, 44));
  const labels = yt.ticks.map((v) => axisNum(v, yt.step));
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 6, r: Math.ceil(labelW) + 18, t: 10, b: 26 };
  const t0 = t[idx[0]];
  const t1 = t[idx[idx.length - 1]];
  const X = linear(t0, t1, m.l + 6, W - m.r - 10);
  const Y = linear(yt.lo, yt.hi, H - m.b, m.t);
  const nodes: SvgNode[] = [];
  yt.ticks.forEach((v, k) => {
    const gy = r1(Y(v));
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: k === 0 ? "viz-axis" : "viz-grid" });
    nodes.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: labels[k], c: "t-tick" });
  });
  // time ticks: hours for 1D, days or months otherwise; none closer than 64 px
  const maxTicks = Math.max(2, Math.floor((W - m.r - m.l) / 64));
  const ticks = input.range === "1d" ? hourTicks(t0, t1, maxTicks) : timeTicks(t0, t1, maxTicks);
  for (const tk of ticks) {
    const tx = X(tk.t);
    const half = textWidth(tk.label, 11, "body") / 2;
    if (tx - half < m.l || tx + half > W - m.r) continue;
    nodes.push({ t: "text", x: r1(tx), y: H - 7, s: tk.label, c: "t-tick", a: "middle" });
  }
  // the line: broken where a reading is missing or where readings are more than 1.6 steps apart
  const gap = RANGE_SPACING[input.range] * 1.6;
  const first = p[idx[0]] as number;
  const last = idx[idx.length - 1];
  const change = (p[last] as number) / first - 1;
  const dir = signedPct(change, 2).startsWith("-") ? "down" : "up";
  const pts: ([number, number] | null)[] = [];
  const lone: number[] = [];
  let prevT: number | null = null;
  let run = 0;
  const endRun = (i: number) => {
    if (run === 1) lone.push(i);
    run = 0;
  };
  let lastI = -1;
  for (let i = 0; i < t.length; i++) {
    const v = p[i];
    if (v === null || !Number.isFinite(v) || !(v > 0)) {
      pts.push(null);
      prevT = null;
      if (lastI >= 0) endRun(lastI);
      continue;
    }
    if (prevT !== null && t[i] - prevT > gap) {
      pts.push(null);
      endRun(lastI);
    }
    pts.push([X(t[i]), Y(v)]);
    prevT = t[i];
    lastI = i;
    run++;
  }
  if (lastI >= 0) endRun(lastI);
  // stretches with no reading between two readings: a muted band, "No data" when there is room for it
  for (let k = 1; k < idx.length; k++) {
    const a = idx[k - 1];
    const b = idx[k];
    if (t[b] - t[a] <= gap) continue;
    const x0 = r1(X(t[a]) + 3);
    const x1 = r1(X(t[b]) - 3);
    if (x1 - x0 < 6) continue;
    nodes.push({ t: "rect", x: x0, y: m.t, w: r1(x1 - x0), h: H - m.b - m.t, c: "viz-gap" });
    if (x1 - x0 >= textWidth("No data", 11, "body") + 12) nodes.push({ t: "text", x: r1((x0 + x1) / 2), y: r1((m.t + H - m.b) / 2 + 4), s: "No data", c: "t-tick", a: "middle" });
  }
  const area = areaPath(pts, H - m.b);
  if (area) nodes.push({ t: "path", d: area, c: dir === "up" ? "w-long" : "w-short", k: "s" });
  const line = linePath(pts);
  if (line) nodes.push({ t: "path", d: line, c: `viz-line ${dir === "up" ? "s-up" : "s-down"}`, k: "s" });
  for (const i of lone) if (i !== last) nodes.push({ t: "circle", cx: r1(X(t[i])), cy: r1(Y(p[i] as number)), r: 2.5, c: dir === "up" ? "m-up" : "m-down", k: "s" });
  nodes.push({ t: "circle", cx: r1(X(t[last])), cy: r1(Y(p[last] as number)), r: 4, c: `${dir === "up" ? "m-up" : "m-down"} ring2`, k: "s" });
  // hits: every time from the first reading to the last, each from halfway to its neighbours
  const span = Array.from({ length: last - idx[0] + 1 }, (_, k) => idx[0] + k);
  const xs = span.map((i) => X(t[i]));
  const hits: Hit[] = span.map((i, j) => {
    const left = j > 0 ? (xs[j - 1] + xs[j]) / 2 : m.l;
    const right = j < span.length - 1 ? (xs[j] + xs[j + 1]) / 2 : W - m.r;
    const v = p[i];
    const has = v !== null && Number.isFinite(v) && v > 0;
    const ch = has ? (v as number) / first - 1 : 0;
    const chText = signedPct(ch, 2);
    const dir = chText.startsWith("+") ? "up" : chText.startsWith("-") ? "down" : undefined;
    return {
      key: `p${i}`,
      x: r1(left),
      y: m.t,
      w: r1(Math.max(1, right - left)),
      h: H - m.b - m.t,
      cx: r1(xs[j]),
      cy: has ? r1(Y(v as number)) : r1((m.t + H - m.b) / 2),
      dots: has ? [{ x: r1(xs[j]), y: r1(Y(v as number)) }] : undefined,
      tip: has
        ? { value: `${sig(v, 5)} TAO`, name: utcTime(t[i]), rows: [{ key: dir, a: chText, b: "since start" }] }
        : { value: "No reading", name: utcTime(t[i]) },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}

/** The hidden summary (the svg's desc): first and last reading, the change, the span. */
export function priceAnswer(input: PriceInput, subject: string): string {
  const idx = readings(input);
  if (!idx.length) return `${subject}: no readings in this range.`;
  const a = input.p[idx[0]] as number;
  const b = input.p[idx[idx.length - 1]] as number;
  return `${subject}: ${sig(a, 5)} TAO at ${utcTime(input.t[idx[0]])}, ${sig(b, 5)} TAO at ${utcTime(input.t[idx[idx.length - 1]])} (${signedPct(b / a - 1, 2)}).`;
}

/** The text equivalent's rows, newest first: time (UTC) and price in TAO ("No reading" in a gap). */
export function priceRows(input: PriceInput): [string, string][] {
  const out: [string, string][] = [];
  for (let i = input.t.length - 1; i >= 0; i--) {
    const v = input.p[i];
    out.push([utcTime(input.t[i]), v !== null && Number.isFinite(v) && v > 0 ? sig(v, 6) : "No reading"]);
  }
  return out;
}

/** The chart's range buttons. */
export const PRICE_RANGES: { value: PriceRange; label: string }[] = [
  { value: "1d", label: "1D" },
  { value: "1w", label: "1W" },
  { value: "1m", label: "1M" },
];

/**
 * The history route's answer, checked: the subnet and range asked for, and equal-length lists of finite times
 * (ascending) and positive prices. Anything else is null (the range then reads n/a).
 */
export function parseRangeAnswer(body: unknown, netuid: number, range: "1d" | "1w"): { t: number[]; p: number[]; complete: boolean } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { netuid?: unknown; range?: unknown; t?: unknown; p?: unknown; complete?: unknown };
  if (b.netuid !== netuid || b.range !== range || !Array.isArray(b.t) || !Array.isArray(b.p) || b.t.length !== b.p.length) return null;
  const t = b.t as unknown[];
  const p = b.p as unknown[];
  for (let i = 0; i < t.length; i++) {
    const ti = t[i];
    const pi = p[i];
    if (typeof ti !== "number" || !Number.isFinite(ti) || (i > 0 && ti <= (t[i - 1] as number))) return null;
    if (typeof pi !== "number" || !Number.isFinite(pi) || pi < 0) return null;
  }
  return { t: t as number[], p: p as number[], complete: b.complete === true };
}

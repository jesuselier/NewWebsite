// TAO price: daily candles (or the close line) and a volume pane, 30D / 90D / 1Y / ALL (BUILD-SPEC 7.5). Before
// Hyperliquid's first TAO candle (Feb 19, 2024) the candles are MEXC spot TAO/USDT's (lib/hub/taoEarly.ts, put in front
// by the server: candles.ts withEarlyCandles), so ALL starts on Mar 4, 2023 as TAO DCA's and TAO vs BTC's do (Jesus, Dec
// 15, 2026: "tao price & tao vs btc should be the same"); `h0` says where Hyperliquid's begin.
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the stat tiles' values, the svg's hidden summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { candleMode, closeAverages, highestClose, indexAtOrAfter, lastCross, rangeStats, sliceRange, type RangeStats, type TaoRange } from "../candles.ts";
import { compact, num, signedPct, usdPrice, utcDay } from "../format.ts";
import { axisNum, linear, niceStep, timeTicks } from "../viz/scale.ts";
import { linePath, r1, textWidth } from "../viz/marks.ts";
import type { Candle } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";

export type TaoPriceInput = {
  /** Every daily candle, oldest first (MEXC's before `h0`); the last is today's (in progress when `partial`). */
  candles: Candle[];
  range: TaoRange;
  /** The first halving, drawn as a labelled reference line when inside the range. */
  halving: { ts: number };
  /** The last candle is today's and still open. */
  partial: boolean;
  /** The 50D and 200D averages, one per candle (closeAverages); computed here when not given. Drawn on AVG_RANGES. */
  avgs?: TaoAverages;
  /** Hyperliquid's first candle (open time, ms) when MEXC's candles are in front of it; the days before it are MEXC
   * spot's (their crosshair and volume say so, and no volume bar mixes the two venues). Absent: every candle is
   * Hyperliquid's. */
  h0?: number | null;
};

/** A candle that opened before Hyperliquid's first (`h0`): MEXC spot's, from the seed. */
export function isEarly(t: number, h0: number | null | undefined): boolean {
  return typeof h0 === "number" && t < h0;
}

/** The panel's source line when the range starts on MEXC's candles: TAO DCA's own words (charts/dca.ts
 * DCA_SOURCE_EARLY), and TAO vs BTC's (taoBtc.ts). */
export const SOURCE_EARLY = "MEXC spot, then Hyperliquid perp";
/** The source line when every candle in the range is Hyperliquid's (at most 5 words, as TAO DCA's). */
export const TAO_SOURCE = "Hyperliquid TAO perp daily candles";

/** The key row's source line for a range's candles (TaoPrice.tsx, the same place as TAO DCA's and TAO vs BTC's). */
export function taoSource(slice: Candle[], h0: number | null | undefined): string {
  return slice.length && isEarly(slice[0][0], h0) ? SOURCE_EARLY : TAO_SOURCE;
}

/** Where a series' candles switch from MEXC's to Hyperliquid's: the last MEXC day and the first Hyperliquid day (ms;
 * null when every candle is MEXC's); null without a MEXC candle. */
export function sourceSplit(candles: Candle[], h0: number | null | undefined): { mexcTo: number; hlFrom: number | null } | null {
  let mexcTo: number | null = null;
  let hlFrom: number | null = null;
  for (const k of candles) {
    if (isEarly(k[0], h0)) mexcTo = k[0];
    else if (hlFrom === null) hlFrom = k[0];
  }
  return mexcTo === null ? null : { mexcTo, hlFrom };
}

/** How to read this, the price lines (as TAO vs BTC's): Hyperliquid's perp, and before its first day MEXC spot's
 * candles, each with its span, over every candle (not the range). */
export function taoSourceLines(candles: Candle[], h0: number | null | undefined): { term: string; text: string }[] {
  const split = sourceSplit(candles, h0);
  const hl = { term: "Prices", text: "Hyperliquid's TAO perpetual, UTC daily candles and volume" };
  if (!split) return [hl];
  return [
    split.hlFrom !== null ? { term: "Hyperliquid", text: `TAO perp, UTC daily candles and volume from ${utcDate(split.hlFrom)}` } : hl,
    { term: "MEXC spot", text: `TAO/USDT, UTC daily candles and volume to ${utcDate(split.mexcTo)}` },
  ];
}

/** The 50D and 200D simple moving averages of the daily closes, one value per candle (lib/hub/candles.ts). */
export type TaoAverages = { d50: (number | null)[]; d200: (number | null)[] };

/** The ranges that draw the 50D and 200D lines: never 30D, where the 200D line sits far above a month of candles and
 * would squash them (Dec 14, 2026: $224.72 against $143 to $200). */
export const AVG_RANGES: readonly TaoRange[] = ["90D", "1Y", "ALL"];

/** The averages' legend keys and tooltip names (2 words each). */
export const AVG_LABELS = { d50: "50D avg", d200: "200D avg" } as const;

/** The averages of every candle (today's open one at yesterday's). */
export function taoAverages(candles: Candle[], partial: boolean): TaoAverages {
  return closeAverages(candles, partial);
}

/** The "From record close" tile: the price now against the highest completed daily close, with that close. */
export function recordTile(candles: Candle[], partial: boolean, px: number | null): { change: number | null; close: number; t: number } | null {
  const rec = highestClose(candles, partial);
  if (!rec) return null;
  return { change: px !== null && px > 0 ? px / rec.close - 1 : null, close: rec.close, t: rec.t };
}

/**
 * How to read this, the averages' lines: the latest 50D and 200D values (completed closes), the side the 50D is on and
 * the first day of that run (the last cross), and the price now against the 200D. null without a 200D value.
 */
export function averagesNow(
  candles: Candle[],
  avgs: TaoAverages,
  partial: boolean,
  px: number | null,
): { d50: number | null; d200: number; cross: { t: number; under: boolean } | null; vs200: number | null } | null {
  const upTo = partial ? candles.length - 1 : candles.length;
  if (upTo < 1) return null;
  const d200 = avgs.d200[upTo - 1];
  if (d200 === null || d200 === undefined) return null;
  const c = lastCross(avgs.d50, avgs.d200, upTo);
  return {
    d50: avgs.d50[upTo - 1] ?? null,
    d200,
    cross: c ? { t: candles[c.i][0], under: c.under } : null,
    vs200: px !== null && px > 0 ? px / d200 - 1 : null,
  };
}

/** Below this plot width the chart is the phone variant: the close line at every range, shorter panes. */
export const TAO_PHONE_W = 600;

/** "Dec 15, 2025" (UTC). */
export function utcDate(ms: number): string {
  return `${utcDay(ms)}, ${new Date(ms).getUTCFullYear()}`;
}

/** A signed change, sign and colour only (no triangle): "+2.4%", "-18.3%", "0.0%"; "n/a" when unknown. */
export function triPct(x: number | null, decimals = 1): string {
  if (x === null || !Number.isFinite(x)) return "n/a";
  return signedPct(x, decimals);
}

/**
 * What each range is called: in the svg's hidden summary (`span`), on its two stat tiles (`change`, `high`: at most 4
 * words, no colon, as short as "90D change" and "90D high" read, so no label takes a second line on one range only and
 * the panel keeps its height, Dec 14, 2026 B2 review) and in the table's caption. ALL's change and high read "All
 * change" and "All high" at every width: since MEXC's candles are in front, ALL starts before TAO listed on Hyperliquid,
 * so "Since listing" would be wrong (Dec 15, 2026); its span and table words are the first candle's day (rangeSpan).
 */
export const RANGE_WORDS: Record<TaoRange, { span: string; label: string; change: string; high: string; table: string }> = {
  "30D": { span: "over 30 days", label: "30D", change: "30D change", high: "30D high", table: "the last 30 days" },
  "90D": { span: "over 90 days", label: "90D", change: "90D change", high: "90D high", table: "the last 90 days" },
  "1Y": { span: "over the past year", label: "1Y", change: "1Y change", high: "1Y high", table: "the past year" },
  ALL: { span: "since it listed on Hyperliquid", label: "All", change: "All change", high: "All high", table: "since listing" },
};

/** A range's span words for its candles: ALL from MEXC's first day is "since Mar 4, 2023" (as TAO vs BTC's), not
 * Hyperliquid's listing; `table` for the table's caption. */
export function rangeSpan(slice: Candle[], range: TaoRange, h0: number | null | undefined, table = false): string {
  if (range === "ALL" && slice.length && isEarly(slice[0][0], h0)) return `since ${utcDate(slice[0][0])}`;
  return table ? RANGE_WORDS[range].table : RANGE_WORDS[range].span;
}

/** Round ticks inside [a, b], as many as fit up to `count` (the domain itself stays the data's, padded). */
export function ticksInside(a: number, b: number, count: number): { step: number; ticks: number[] } {
  let step = niceStep((b - a) / 12);
  for (let k = 0; k < 40; k++) {
    const ticks: number[] = [];
    for (let i = Math.ceil(a / step - 1e-9); i * step <= b + 1e-9; i++) ticks.push(Number((i * step).toPrecision(12)));
    if (ticks.length <= count) return { step, ticks };
    step = niceStep(step * 1.0001);
  }
  return { step: b - a, ticks: [a, b] };
}

/**
 * The price axis: the round ticks of ticksInside (at most `count`), or a finer round step (up to `count` + 3 ticks)
 * while fewer than 3 of them would carry a label (`labelled`: inside the pane, clear of its bottom edge).
 */
export function priceTicks(a: number, b: number, count: number, labelled: (v: number) => boolean): { step: number; ticks: number[] } {
  const first = ticksInside(a, b, count);
  if (first.ticks.filter(labelled).length >= 3) return first;
  for (let c = count + 1; c <= count + 3; c++) {
    const t = ticksInside(a, b, c);
    if (t.ticks.filter(labelled).length >= 3) return t;
  }
  return first;
}

/** The range's candles and their stats (the stat tiles and the svg's summary). */
export function taoRange(candles: Candle[], range: TaoRange): { slice: Candle[]; stats: RangeStats } | null {
  const slice = sliceRange(candles, range);
  return slice.length ? { slice, stats: rangeStats(slice) } : null;
}

/**
 * The range's two stat tiles, plain numbers (TaoPrice formats them): its change (last close over first open, less 1)
 * and its highest single trade, with when it was. null when the range has no candles (the tiles show n/a). "Now" and
 * its 24h change are the marks' (a second source), not the candles'.
 */
export function taoTiles(candles: Candle[], range: TaoRange): { change: number; high: number; highT: number } | null {
  const r = taoRange(candles, range);
  return r ? { change: r.stats.change, high: r.stats.high, highT: r.stats.highT } : null;
}

/**
 * The svg's summary (its <desc>, never shown), one sentence from the same numbers as the tiles: "Down 18.3% over 90
 * days; highest trade $341.48 on Sep 14, lowest $165.47 on Nov 21." High and low are the range's wicks (single trades
 * inside a day), which the chart marks and labels at every width. Dates carry the year on the 1Y and ALL ranges. A
 * range that starts on MEXC's candles says so, as TAO vs BTC's summary: "Up 47.4% since Mar 4, 2023 (MEXC spot); ...
 * lowest $29.00 on May 8, 2023 (MEXC)."
 */
export function taoAnswer(candles: Candle[], range: TaoRange, h0?: number | null): string {
  const r = taoRange(candles, range);
  if (!r) return "No TAO candles in this range.";
  const { stats, slice } = r;
  const long = range === "1Y" || range === "ALL";
  const day = (t: number) => `${long ? utcDate(t) : utcDay(t)}${isEarly(t, h0) ? " (MEXC)" : ""}`;
  const pct = signedPct(Math.abs(stats.change), 1).replace(/^\+/, "");
  const dir = stats.change >= 0 ? "Up" : "Down";
  const span =
    range === "ALL" ? (isEarly(slice[0][0], h0) ? `${rangeSpan(slice, range, h0)} (MEXC spot)` : `since it listed on Hyperliquid on ${utcDate(slice[0][0])}`) : RANGE_WORDS[range].span;
  return `${dir} ${pct} ${span}; highest trade ${usdPrice(stats.high)} on ${day(stats.highT)}, lowest ${usdPrice(stats.low)} on ${day(stats.lowT)}.`;
}

/** A table cell for an average that does not exist yet (fewer closes since TAO listed than its days): the screener's
 * word for a subnet newer than a column's window, never n/a (Dec 14, 2026 B2 review). */
export const AVG_NEW = "new";

/**
 * The table view: one row a day, newest first (day, open, high, low, close, volume in TAO), and with `avgs` on a range
 * that draws them, the day's 50D and 200D averages after the close (AVG_NEW before there are enough closes).
 */
export function taoTableRows(candles: Candle[], range: TaoRange, partial: boolean, avgs?: TaoAverages): string[][] {
  const slice = sliceRange(candles, range);
  const last = slice.length - 1;
  const first = candles.length - slice.length;
  const lines = avgs && AVG_RANGES.includes(range);
  return slice
    .map((k, i) => {
      const row = [`${utcDate(k[0])}${partial && i === last ? ", in progress" : ""}`, usdPrice(k[1]), usdPrice(k[2]), usdPrice(k[3]), usdPrice(k[4])];
      if (lines) row.push(...[avgs.d50[first + i], avgs.d200[first + i]].map((v) => (v === null || v === undefined ? AVG_NEW : usdPrice(v))));
      row.push(num(k[5]));
      return row;
    })
    .reverse();
}

/**
 * The table's caption: what the columns hold over the range, newest first; "new" before 50 or 200 closes on ALL; and
 * where the range's candles come from when it reaches MEXC's (as TAO vs BTC's caption).
 */
export function taoTableCaption(candles: Candle[], range: TaoRange, lines: boolean, h0?: number | null): string {
  const slice = sliceRange(candles, range);
  const split = sourceSplit(slice, h0);
  const early = split ? `; MEXC spot candles to ${utcDate(split.mexcTo)}${split.hlFrom !== null ? `, Hyperliquid's from ${utcDate(split.hlFrom)}` : ""}` : "";
  return `TAO daily prices${lines ? ", 50D and 200D averages," : ""} in US dollars and volume in TAO, ${rangeSpan(slice, range, h0, true)}, newest first${lines && range === "ALL" ? `; ${AVG_NEW} before 50 or 200 closes` : ""}${early}`;
}

/** Days per volume bar: one a day while a day's slot is at least 2.5 px, else a week, two weeks or 30 days. */
export function volumeBinDays(slotPx: number): number {
  return [1, 7, 14, 30].find((b) => b * slotPx >= 2.5) ?? 30;
}

/**
 * The volume bars' first and last index in a range of `n` candles, `bin` days each: counted from the range's first
 * candle, or, when the range holds MEXC's days and then Hyperliquid's (`joint`: Hyperliquid's first index, above 0),
 * from the joint both ways, so no bar averages one venue's volume with the other's (the first bar may be shorter).
 */
export function volumeBins(n: number, bin: number, joint = 0): { i0: number; i1: number }[] {
  const edges: number[] = [];
  for (let e = joint; e > 0; e -= bin) edges.unshift(e);
  edges.unshift(0);
  for (let e = Math.max(joint, 0) + bin; e < n; e += bin) edges.push(e);
  return edges.filter((e) => e < n).map((e, k, a) => ({ i0: e, i1: k + 1 < a.length ? a[k + 1] - 1 : n - 1 }));
}

/** The halving's reference line label (its date is in the tooltip and How to read this). */
export const HALVING_LABEL = "Halving";

/**
 * The chart at a width: a price pane (right axis in USD, horizontal grid) over a separate volume pane (its own scale,
 * one tick, "300K TAO"). Candles while a body is at least 7 px wide (up hollow, down filled), else the close as a 1.5 px
 * line with an end dot; phones always draw the line. No caption and no annotation: the ticks carry the units and the
 * tiles the range's change and high. Volume bars are binned (weekly and up) where a day would be under 2.5 px. The
 * first halving is a 1px reference line labelled "Halving" when in range. One hit per day ("x" mode: the crosshair
 * snaps to the day).
 */
export function layoutTaoPrice(input: TaoPriceInput, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const phone = W < TAO_PHONE_W;
  const all = input.candles;
  const S = sliceRange(all, input.range);
  // the top margin holds the halving label
  const m = { l: 4, r: phone ? 58 : 64, t: 22, b: 26 };
  const PH = phone ? 220 : 340;
  const VH = phone ? 36 : 60;
  const GAP = 14;
  const H = m.t + PH + GAP + VH + m.b;
  const n = S.length;
  if (!n) return { w: W, h: H, nodes: [{ t: "text", x: W / 2, y: H / 2, s: "No candles", c: "t-empty", a: "middle" }], hits: [], hitMode: "x" };

  const iw = W - m.l - m.r;
  const slot = iw / n;
  const cm = candleMode(slot);
  const candles = !phone && cm.mode === "candles";
  const bodyW = cm.bodyW;
  const stats = rangeStats(S);
  // the 50D and 200D lines on 90D, 1Y and ALL: each candle's averages, sliced as the candles are
  const first = all.length - n;
  const avgs = AVG_RANGES.includes(input.range) ? (input.avgs ?? taoAverages(all, input.partial)) : null;
  const a50 = avgs ? avgs.d50.slice(first, first + n) : [];
  const a200 = avgs ? avgs.d200.slice(first, first + n) : [];
  const avgVals = [...a50, ...a200].filter((v): v is number => v !== null && Number.isFinite(v));
  // the domain holds what is drawn: the wicks with candles, the closes with the line, and the average lines
  const closes = S.map((k) => k[4]);
  const lo = Math.min(candles ? stats.low : Math.min(...closes), ...avgVals);
  const hi = Math.max(candles ? stats.high : Math.max(...closes), ...avgVals);
  const span = hi - lo || hi * 0.02 || 1;
  const pad = span * 0.06;
  const y0 = lo - pad;
  const y1 = hi + pad;
  const y = linear(y0, y1, m.t + PH, m.t);
  const x = (i: number) => m.l + slot * (i + 0.5);
  const vb = m.t + PH + GAP + VH;

  const nodes: SvgNode[] = [];
  // price grid and right axis: as many round prices as fit inside the pane (at most 6, 4 on phones), and never fewer
  // than 3 labelled ones (a label at the pane's very bottom would sit on the volume pane's tick: the gridline alone
  // says it), so a phone's 210 px pane still reads as a scale
  const labelled = (v: number) => y(v) >= m.t - 1 && y(v) <= m.t + PH - 10;
  const yt = priceTicks(y0, y1, phone ? 4 : 6, labelled);
  for (const v of yt.ticks) {
    const py = y(v);
    if (py < m.t - 1 || py > m.t + PH + 1) continue;
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: r1(py), y2: r1(py), c: "viz-grid" });
    if (labelled(v)) nodes.push({ t: "text", x: W - m.r + 10, y: r1(py + 4), s: `$${axisNum(v, yt.step)}`, c: "t-tick" });
  }
  // volume pane: baseline, bars (a day each, or binned), one tick at the tallest bar, in TAO. Before Hyperliquid's first
  // day the volume is MEXC spot's, as the candles above it: the bins meet at that day, so no bar mixes the two venues
  const bin = volumeBinDays(slot);
  const joint = typeof input.h0 === "number" && isEarly(S[0][0], input.h0) ? S.findIndex((k) => k[0] >= (input.h0 as number)) : -1;
  const bars = volumeBins(n, bin, joint > 0 ? joint : 0).map(({ i0, i1 }) => {
    let sum = 0;
    for (let i = i0; i <= i1; i++) sum += S[i][5];
    return { i0, i1, v: sum / (i1 - i0 + 1) };
  });
  const vmax = Math.max(...bars.map((b) => b.v), 0) || 1;
  const vy = (v: number) => vb - (v / vmax) * VH;
  nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: vb, y2: vb, c: "viz-axis" });
  nodes.push({ t: "text", x: W - m.r + 8, y: r1(vy(vmax) + 4), s: `${compact(vmax)} TAO`, c: "t-tick" });
  const dayW = Math.max(1, candles ? bodyW : Math.min(slot * 0.7, 6));
  // plain rects (a few px wide, rounding would not show); a day's bar is keyed to the day so the hovered one lights
  // up, a binned bar to its bin (the tooltip gives the day's own volume)
  bars.forEach((b, j) => {
    const hgt = Math.max(0.5, vb - vy(b.v));
    const left = bin === 1 ? x(b.i0) - dayW / 2 : x(b.i0) - slot / 2 + 0.5;
    const w = bin === 1 ? dayW : Math.max(1, (b.i1 - b.i0 + 1) * slot - 1);
    nodes.push({ t: "rect", x: r1(left), y: r1(vb - hgt), w: r1(w), h: r1(hgt), c: "m-other tao-vol", k: bin === 1 ? `d${b.i0}` : `v${j}` });
  });
  // the first halving: a reference line and one word, kept inside the figure
  const hIdx = indexAtOrAfter(S, input.halving.ts);
  if (hIdx >= 0) {
    const hx = r1(x(hIdx));
    nodes.push({ t: "line", x1: hx, x2: hx, y1: m.t - 8, y2: vb, c: "viz-ref" });
    const tw = textWidth(HALVING_LABEL, 11);
    const lx = hx + 6 + tw <= W - m.r ? hx + 6 : Math.max(0, hx - 6 - tw);
    nodes.push({ t: "text", x: r1(lx), y: m.t - 10, s: HALVING_LABEL, c: "t-tick" });
  }
  // the averages under the price marks: two solid neutral lines that differ by weight and token (never by dashes): the
  // 50D in tick colour at 2 px, the 200D a 1 px reference line (charts-bittensor.css; both 5.47:1 on the panel, Dec 14,
  // 2026 B2 review: the 50D was the context grey, 2.04:1)
  if (avgs) {
    const path = (vals: (number | null)[]) => linePath(vals.map((v, i) => (v === null ? null : [x(i), y(v)])));
    const p200 = path(a200);
    const p50 = path(a50);
    if (p50) nodes.push({ t: "path", d: p50, c: "tao-a50" });
    if (p200) nodes.push({ t: "path", d: p200, c: "tao-a200" });
  }
  // price marks
  if (candles) {
    S.forEach((k, i) => {
      const [, o, h, l, c] = k;
      const up = c >= o;
      const cx = r1(x(i));
      const top = y(Math.max(o, c));
      const bh = Math.max(1, Math.abs(y(o) - y(c)));
      const key = `d${i}`;
      nodes.push({ t: "line", x1: cx, x2: cx, y1: r1(y(h)), y2: r1(y(l)), c: up ? "m-wick-up" : "m-wick-down", k: key });
      if (up) nodes.push({ t: "rect", x: r1(x(i) - bodyW / 2 + 0.5), y: r1(top + 0.5), w: r1(bodyW - 1), h: r1(Math.max(0.5, bh - 1)), rx: 1, c: "m-hollow-up", k: key });
      else nodes.push({ t: "rect", x: r1(x(i) - bodyW / 2), y: r1(top), w: r1(bodyW), h: r1(bh), rx: 1, c: "m-down", k: key });
    });
  } else {
    nodes.push({ t: "path", d: linePath(S.map((k, i) => [x(i), y(k[4])])), c: "viz-price", k: "close" });
    nodes.push({ t: "circle", cx: r1(x(n - 1)), cy: r1(y(S[n - 1][4])), r: 4, c: "m-price ring2", k: "close" });
  }
  // x ticks: days, months or years, each at the first candle on or after it, kept inside the plot
  const tt = timeTicks(S[0][0], S[n - 1][0], phone ? 3 : 7);
  let lastRight = -Infinity;
  for (const tk of tt) {
    const i = S.findIndex((k) => k[0] >= tk.t);
    if (i < 0) continue;
    const half = textWidth(tk.label, 11) / 2;
    const tx = Math.max(m.l + half, Math.min(W - m.r - half, x(i)));
    if (tx - half < lastRight + 8) continue;
    lastRight = tx + half;
    nodes.push({ t: "text", x: r1(tx), y: H - 6, s: tk.label, c: "t-tick", a: "middle" });
  }

  // one hit per day: the crosshair, a dot on the close (line mode) and the day's numbers
  const hits: Hit[] = S.map((k, i) => {
    const [t, o, h, l, c, v] = k;
    const prev = first + i > 0 ? all[first + i - 1][4] : null;
    const today = input.partial && i === n - 1;
    // a MEXC day (before Hyperliquid's first): its close and volume are MEXC spot's, as TAO DCA's and TAO vs BTC's say
    const mexc = isEarly(t, input.h0);
    return {
      key: `d${i}`,
      x: r1(x(i) - slot / 2),
      y: m.t,
      w: r1(slot),
      h: vb - m.t,
      cx: r1(x(i)),
      cy: r1(y(c)),
      dots: candles ? undefined : [{ x: r1(x(i)), y: r1(y(c)) }],
      tip: {
        value: usdPrice(c),
        name: today ? `${utcDate(t)}, in progress (last price)` : `${utcDate(t)}, ${mexc ? "MEXC close" : "close"} (UTC day)`,
        rows: [
          ...(prev ? [{ a: signedPct(c / prev - 1, 2), b: "vs previous close" }] : []),
          { a: usdPrice(o), b: "open" },
          { a: usdPrice(h), b: "high" },
          { a: usdPrice(l), b: "low" },
          { a: `${num(v)} TAO`, b: mexc ? "volume, MEXC spot" : "volume" },
          ...(avgs && a50[i] !== null ? [{ key: "tick" as const, a: usdPrice(a50[i]), b: AVG_LABELS.d50 }] : []),
          ...(avgs && a200[i] !== null ? [{ key: "ref" as const, a: usdPrice(a200[i]), b: AVG_LABELS.d200 }] : []),
        ],
      },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: vb } };
}

// TAO price: daily candles (or the close line) and a volume pane, 30D / 90D / 1Y / ALL (BUILD-SPEC 7.5).
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the answer sentence, hit regions with tooltips, table rows. No React, no DOM; run-time imports only from the
// hub's pure modules by .ts path.
import { candleMode, indexAtOrAfter, rangeStats, sliceRange, type RangeStats, type TaoRange } from "../candles.ts";
import { compact, num, signedPct, usdPrice, utcDay } from "../format.ts";
import { axisNum, linear, niceStep, timeTicks } from "../viz/scale.ts";
import { linePath, r1, textWidth } from "../viz/marks.ts";
import type { Candle } from "../types";
import type { ChartModel, Hit, SvgNode } from "../viz/model";

export type TaoPriceInput = {
  /** Every daily candle since listing, oldest first; the last is today's (in progress when `partial`). */
  candles: Candle[];
  range: TaoRange;
  /** The first halving, drawn as a labelled reference line when inside the range. */
  halving: { ts: number };
  /** The last candle is today's and still open. */
  partial: boolean;
};

/** Below this plot width the chart is the phone variant: the close line at every range, shorter panes. */
export const TAO_PHONE_W = 600;

/** "Dec 15, 2025" (UTC). */
export function utcDate(ms: number): string {
  return `${utcDay(ms)}, ${new Date(ms).getUTCFullYear()}`;
}

/** "+2.4%" with a drawn-in-text triangle: "▲ +2.4%", "▼ -18.3%", "0.0%". */
export function triPct(x: number | null, decimals = 1): string {
  if (x === null || !Number.isFinite(x)) return "n/a";
  const s = signedPct(x, decimals);
  return /^[+]/.test(s) ? `▲ ${s}` : /^-/.test(s) ? `▼ ${s}` : s;
}

/** What each range is called in a sentence, in the stat labels and in the table's caption. */
export const RANGE_WORDS: Record<TaoRange, { span: string; label: string; table: string }> = {
  "30D": { span: "over 30 days", label: "30D", table: "the last 30 days" },
  "90D": { span: "over 90 days", label: "90D", table: "the last 90 days" },
  "1Y": { span: "over the past year", label: "1Y", table: "the past year" },
  ALL: { span: "since it listed on Hyperliquid", label: "All", table: "since listing" },
};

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

/** The range's candles and their stats (the stat row and the answer). */
export function taoRange(candles: Candle[], range: TaoRange): { slice: Candle[]; stats: RangeStats } | null {
  const slice = sliceRange(candles, range);
  return slice.length ? { slice, stats: rangeStats(slice) } : null;
}

/**
 * The answer line, one sentence: "Down 18.3% over 90 days; highest trade $341.48 on Sep 14, lowest $165.47 on Nov 21." High and low
 * are the range's wicks (single trades inside a day), which the chart marks and labels at every width, so a reader
 * who looks for them on a close line finds them. Dates carry the year on the 1Y and ALL ranges.
 */
export function taoAnswer(candles: Candle[], range: TaoRange): string {
  const r = taoRange(candles, range);
  if (!r) return "No TAO candles in this range.";
  const { stats, slice } = r;
  const long = range === "1Y" || range === "ALL";
  const day = (t: number) => (long ? utcDate(t) : utcDay(t));
  const pct = signedPct(Math.abs(stats.change), 1).replace(/^\+/, "");
  const dir = stats.change >= 0 ? "Up" : "Down";
  const span = range === "ALL" ? `since it listed on Hyperliquid on ${utcDate(slice[0][0])}` : RANGE_WORDS[range].span;
  return `${dir} ${pct} ${span}; highest trade ${usdPrice(stats.high)} on ${day(stats.highT)}, lowest ${usdPrice(stats.low)} on ${day(stats.lowT)}.`;
}

/** The table view: one row a day, newest first (day, open, high, low, close, volume in TAO). */
export function taoTableRows(candles: Candle[], range: TaoRange, partial: boolean): string[][] {
  const slice = sliceRange(candles, range);
  const last = slice.length - 1;
  return slice
    .map((k, i) => [`${utcDate(k[0])}${partial && i === last ? ", in progress" : ""}`, usdPrice(k[1]), usdPrice(k[2]), usdPrice(k[3]), usdPrice(k[4]), num(k[5])])
    .reverse();
}

/** Days per volume bar: one a day while a day's slot is at least 2.5 px, else a week, two weeks or 30 days. */
export function volumeBinDays(slotPx: number): number {
  return [1, 7, 14, 30].find((b) => b * slotPx >= 2.5) ?? 30;
}

/** The volume pane's caption for a bin size. */
export function volumeCaption(binDays: number): string {
  if (binDays === 1) return "Volume, TAO a day";
  return `Volume, TAO a day, ${binDays === 7 ? "weekly" : `${binDays}-day`} average`;
}

/**
 * The labels on the range's highest and lowest trade, at every width: "Highest trade $341.48, Sep 14" (the word
 * "trade" says why the dot sits off the close line). On 1Y and ALL the date carries its year; a phone gives the month
 * and year ("Apr 2025"), so the longer label still fits a 360 px screen.
 */
export function extremeLabels(stats: RangeStats, range: TaoRange, phone: boolean): { high: string; low: string } {
  const long = range === "1Y" || range === "ALL";
  const day = (t: number) => (!long ? utcDay(t) : phone ? `${utcDay(t).split(" ")[0]} ${new Date(t).getUTCFullYear()}` : utcDate(t));
  return {
    high: `Highest trade ${usdPrice(stats.high)}, ${day(stats.highT)}`,
    low: `Lowest trade ${usdPrice(stats.low)}, ${day(stats.lowT)}`,
  };
}

/** The price pane's caption, naming what is drawn: "DAILY CLOSE, USD" (the line) or "DAILY CANDLES, USD". */
export function priceCaption(candles: boolean): string {
  return candles ? "DAILY CANDLES, USD" : "DAILY CLOSE, USD";
}

/**
 * The chart at a width: a price pane (right axis, horizontal grid) over a separate volume pane (its own scale, one
 * tick, "300K TAO"). Candles while a body is at least 7 px wide (up hollow, down filled), else the close as a 1.5 px
 * line with an end dot; phones always draw the line. The pane's caption names which ("DAILY CLOSE, USD"). The range's highest and lowest trade are labelled at every
 * width: on the line, a dot at the wick's price joined to that day's close by a 1px stem (the line is closes, the
 * high and low are single trades inside a day). Volume bars are binned (weekly and up) where a day would be under
 * 2.5 px. The first halving is a labelled 1px reference line when in range. One hit per day ("x" mode: the crosshair
 * snaps to the day).
 */
export function layoutTaoPrice(input: TaoPriceInput, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const phone = W < TAO_PHONE_W;
  const all = input.candles;
  const S = sliceRange(all, input.range);
  // the top margin holds the price caption (line 1) and the halving label (line 2)
  const m = { l: 4, r: phone ? 58 : 64, t: 42, b: 26 };
  const PH = phone ? 210 : 330;
  const VH = phone ? 36 : 60;
  const GAP = 14;
  const H = m.t + PH + GAP + VH + m.b;
  const n = S.length;
  if (!n) return { w: W, h: H, nodes: [{ t: "text", x: W / 2, y: H / 2, s: "No TAO candles in this range", c: "t-empty", a: "middle" }], hits: [], hitMode: "x" };

  const iw = W - m.l - m.r;
  const slot = iw / n;
  const cm = candleMode(slot);
  const candles = !phone && cm.mode === "candles";
  const bodyW = cm.bodyW;
  const stats = rangeStats(S);
  // the domain always holds the range's wicks (the labelled high and low), with room for their labels
  const lo = stats.low;
  const hi = stats.high;
  const span = hi - lo || hi * 0.02 || 1;
  const pad = Math.max(span * 0.06, (span * 22) / (PH - 44));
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
  // volume pane: baseline, bars (a day each, or binned), one tick at the tallest bar, in TAO
  const bin = volumeBinDays(slot);
  const bars: { i0: number; i1: number; v: number }[] = [];
  for (let i0 = 0; i0 < n; i0 += bin) {
    const i1 = Math.min(n - 1, i0 + bin - 1);
    let sum = 0;
    for (let i = i0; i <= i1; i++) sum += S[i][5];
    bars.push({ i0, i1, v: sum / (i1 - i0 + 1) });
  }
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
  // the first halving, labelled with its full date, kept inside the figure
  const hIdx = indexAtOrAfter(S, input.halving.ts);
  if (hIdx >= 0) {
    const hx = r1(x(hIdx));
    nodes.push({ t: "line", x1: hx, x2: hx, y1: m.t - 10, y2: vb, c: "viz-ref" });
    const label = `First halving, ${utcDate(input.halving.ts)}`;
    const tw = textWidth(label, 12);
    const lx = hx + 6 + tw <= W ? hx + 6 : hx - 6 - tw >= 0 ? hx - 6 - tw : Math.max(0, W - tw);
    nodes.push({ t: "text", x: r1(lx), y: m.t - 12, s: label, c: "t-lab" });
  }
  // the price pane's caption names what is drawn (the close line, or candles), above the halving's row
  nodes.push({ t: "text", x: m.l, y: 12, s: priceCaption(candles), c: "t-cap" });
  // the volume pane's caption on a surface plate, after the halving line so the line never shows between its words
  const vcap = volumeCaption(bin);
  const vcy = r1(vb - VH - 4);
  nodes.push({ t: "rect", x: r1(m.l - 3), y: r1(vcy - 11), w: r1(textWidth(vcap, 11) + 6), h: 15, rx: 3, c: "lab-bg" });
  nodes.push({ t: "text", x: m.l, y: vcy, s: vcap, c: "t-tick" });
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
  // the range's highest and lowest trade: labelled above and below (on the line, a dot and a stem from that day's close)
  const words = extremeLabels(stats, input.range, phone);
  const extremes: { t: number; v: number; s: string; up: boolean }[] = [
    { t: stats.highT, v: stats.high, s: words.high, up: true },
    { t: stats.lowT, v: stats.low, s: words.low, up: false },
  ];
  for (const e of extremes) {
    const i = S.findIndex((k) => k[0] === e.t);
    if (i < 0) continue;
    const ex = r1(x(i));
    const ey = r1(y(e.v));
    if (!candles) {
      nodes.push({ t: "line", x1: ex, x2: ex, y1: r1(y(S[i][4])), y2: ey, c: "viz-ref", k: "extremes" });
      nodes.push({ t: "circle", cx: ex, cy: ey, r: 3.5, c: "m-price ring2", k: "extremes" });
    }
    const tw = textWidth(e.s, 12);
    const lx = Math.max(m.l, Math.min(W - m.r - tw, ex - tw / 2));
    const ly = e.up ? ey - 9 : ey + 17;
    // a surface plate under the words, so a gridline or the halving line never shows between them
    nodes.push({ t: "rect", x: r1(lx - 4), y: r1(ly - 12), w: r1(tw + 8), h: 16, rx: 3, c: "lab-bg" });
    nodes.push({ t: "text", x: r1(lx), y: r1(ly), s: e.s, c: "t-lab" });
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
  const first = all.length - n;
  const hits: Hit[] = S.map((k, i) => {
    const [t, o, h, l, c, v] = k;
    const prev = first + i > 0 ? all[first + i - 1][4] : null;
    const today = input.partial && i === n - 1;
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
        name: today ? `${utcDate(t)}, in progress (last price)` : `${utcDate(t)}, close (UTC day)`,
        rows: [
          ...(prev ? [{ a: triPct(c / prev - 1, 2), b: "vs previous close" }] : []),
          { a: usdPrice(o), b: "open" },
          { a: usdPrice(h), b: "high" },
          { a: usdPrice(l), b: "low" },
          { a: `${num(v)} TAO`, b: "volume" },
        ],
      },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: vb } };
}

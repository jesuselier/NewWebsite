// Bitcoin sentiment: BTC daily closes, every day a dot in its Fear & Greed class's colour, 3M / 1Y / ALL.
// Pure layout (BUILD-SPEC section 5): data and a width in, a ChartModel out (lib/hub/viz/model.ts): plain numbers and
// strings, the svg's hidden summary, hit regions with tooltips, table rows. No React, no DOM; run-time imports only
// from the hub's pure modules by .ts path.
//
// Dots: one path per class of zero-length round-capped segments ("M x,y h0", then "m dx dy h0" from dot to dot,
// marks.ts pathPen), so a year of days is five short paths, not 365 circles (the server renders three widths). Neutral
// is drawn first and the extremes last, so where dots overlap the extremes stay on top. The colours are the five
// --snt-* steps in charts-sentiment.css.
import { DAY_MS } from "../candles.ts";
import { FNG_CLASSES, type FngClass, type SentimentDay } from "../fng.ts";
import { num, usdPrice } from "../format.ts";
import { linePath, pathPen, r1, textWidth } from "../viz/marks.ts";
import { axisUsd, linear, timeTicks } from "../viz/scale.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";
import { priceTicks, utcDate } from "./taoPrice.ts";

export type SentimentRange = "3M" | "1Y" | "ALL";
export const SENTIMENT_RANGES: SentimentRange[] = ["3M", "1Y", "ALL"];
export const SENTIMENT_DEFAULT_RANGE: SentimentRange = "1Y";
/** Days in each range, counted back from the latest joined day (that day is day 1). ALL: every joined day. */
export const SENTIMENT_RANGE_DAYS: Record<SentimentRange, number> = { "3M": 90, "1Y": 365, ALL: Infinity };

/** What a range is called in the svg's summary ("Over the past year") and the table's caption ("the past year"). */
export function rangeWords(range: SentimentRange, firstDay: number): { span: string; table: string } {
  if (range === "3M") return { span: "Over the last 90 days", table: "the last 90 days" };
  if (range === "1Y") return { span: "Over the past year", table: "the past year" };
  return { span: `Since ${dayDate(firstDay)}`, table: `since ${dayDate(firstDay)}` };
}

/** Below this plot width the chart is the phone variant: a shorter plot, fewer ticks. */
export const SENTIMENT_PHONE_W = 600;

/** The UTC day number as "Dec 3, 2026". */
export function dayDate(day: number): string {
  return utcDate(day * DAY_MS);
}

/** The joined days of a range: every day within the last N days of the latest one (by date, so a gap never pulls in an older day). */
export function sliceDays(days: SentimentDay[], range: SentimentRange): SentimentDay[] {
  if (!days.length) return [];
  const n = SENTIMENT_RANGE_DAYS[range];
  if (!Number.isFinite(n)) return days.slice();
  const from = days[days.length - 1][0] - (n - 1);
  let i = days.length;
  while (i > 0 && days[i - 1][0] >= from) i--;
  return days.slice(i);
}

/** Days per class in a slice, fear to greed. */
export function classCounts(days: SentimentDay[]): [number, number, number, number, number] {
  const out: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const d of days) out[d[3]]++;
  return out;
}

/**
 * The svg's summary (its <desc>, never shown): "Over the past year: 98 days of Extreme fear, 120 of Fear, 41 of
 * Neutral, 79 of Greed, 27 of Extreme greed. Latest: BTC $53,828 on Dec 3, 2026, index 13, Extreme fear."
 */
export function sentimentAnswer(days: SentimentDay[], range: SentimentRange): string {
  const s = sliceDays(days, range);
  if (!s.length) return "No days with both a BTC close and a Fear & Greed reading.";
  const c = classCounts(s);
  const span = rangeWords(range, s[0][0]).span;
  const parts = FNG_CLASSES.map((name, i) => (i === 0 ? `${num(c[i])} days of ${name}` : `${num(c[i])} of ${name}`));
  const last = s[s.length - 1];
  return `${span}: ${parts.join(", ")}. Latest: BTC ${usdPrice(last[1])} on ${dayDate(last[0])}, index ${last[2]}, ${FNG_CLASSES[last[3]]}.`;
}

/** The table view: one row a day, newest first (date, BTC close, reading, class). */
export function sentimentTableRows(days: SentimentDay[], range: SentimentRange, partial: boolean): string[][] {
  const s = sliceDays(days, range);
  const last = s.length - 1;
  return s.map((d, i) => [`${dayDate(d[0])}${partial && i === last ? ", in progress" : ""}`, usdPrice(d[1]), String(d[2]), FNG_CLASSES[d[3]]]).reverse();
}

/** Dot radius for a day's width in px: separate dots on 3M, a dense ribbon on ALL. */
export function dotRadius(dayPx: number): number {
  return dayPx >= 7 ? 3.5 : dayPx >= 2.5 ? 2.75 : dayPx >= 1 ? 2.25 : 1.75;
}

/** The draw order of the classes: neutral at the bottom, the extremes on top. */
export const CLASS_DRAW_ORDER: FngClass[] = [2, 1, 3, 0, 4];

/** The chart's frame at a width with one centred line ("BTC price unavailable"), the plot's own height. */
export function emptySentiment(width: number, message: string): ChartModel {
  const W = Math.max(240, Math.round(width));
  return emptyModel(W, W < SENTIMENT_PHONE_W ? 278 : 398, message);
}

export type SentimentInput = {
  /** Every joined day, oldest first. */
  days: SentimentDay[];
  range: SentimentRange;
  /** The last day's close is today's, still open (the price at the read). */
  partial: boolean;
};

/**
 * The chart at a width: BTC's daily close (right axis in USD, horizontal grid) as a faint 1px line, with every day a
 * dot in its class's colour, positioned by date (a day without a reading is a gap in the dots, never filled). No
 * caption and no annotation: the tiles carry the readings, the legend the classes. One hit per day ("x" mode: the
 * crosshair snaps to the day); the hover dot wears the day's class.
 */
export function layoutSentiment(input: SentimentInput, width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const phone = W < SENTIMENT_PHONE_W;
  const S = sliceDays(input.days, input.range);
  const m = { l: 4, r: phone ? 50 : 58, t: 12, b: 26 };
  const PH = phone ? 240 : 360;
  const H = m.t + PH + m.b;
  const n = S.length;
  if (!n) return emptySentiment(W, "No readings");

  const iw = W - m.l - m.r;
  const d0 = S[0][0];
  const span = S[n - 1][0] - d0 + 1;
  const dayPx = iw / span;
  const x = (day: number) => m.l + dayPx * (day - d0 + 0.5);
  const closes = S.map((d) => d[1]);
  const lo = Math.min(...closes);
  const hi = Math.max(...closes);
  const pad = (hi - lo || hi * 0.02 || 1) * 0.06;
  const y0 = lo - pad;
  const y1 = hi + pad;
  const y = linear(y0, y1, m.t + PH, m.t);

  const nodes: SvgNode[] = [];
  // price grid and right axis: round prices inside the plot (at most 6, 4 on phones), never fewer than 3 labelled
  const labelled = (v: number) => y(v) >= m.t - 1 && y(v) <= m.t + PH - 8;
  const yt = priceTicks(y0, y1, phone ? 4 : 6, labelled);
  for (const v of yt.ticks) {
    const py = y(v);
    if (py < m.t - 1 || py > m.t + PH + 1) continue;
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: r1(py), y2: r1(py), c: "viz-grid" });
    if (labelled(v)) nodes.push({ t: "text", x: W - m.r + 10, y: r1(py + 4), s: axisUsd(v), c: "t-tick" });
  }
  nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: m.t + PH, y2: m.t + PH, c: "viz-axis" });
  // the close as a faint line under the dots (it bridges a day without a reading; it is never a mark)
  nodes.push({ t: "path", d: linePath(S.map((d) => [x(d[0]), y(d[1])])), c: "snt-line" });
  // the dots: one path per class
  const r = dotRadius(dayPx);
  const size = r >= 3.5 ? "snt-r4" : r >= 2.75 ? "snt-r3" : r >= 2.25 ? "snt-r2" : "snt-r1";
  for (const k of CLASS_DRAW_ORDER) {
    const pen = pathPen();
    for (const day of S) {
      if (day[3] !== k) continue;
      pen.hop(x(day[0]), y(day[1]));
      pen.dot();
    }
    const d = pen.d();
    if (d) nodes.push({ t: "path", d, c: `snt-dots snt-c${k} ${size}`, k: `c${k}` });
  }
  // x ticks: days, months or years at their own date, kept inside the plot (at most 4 on phones: on 1Y the quarters,
  // Jan, Apr, Jul and Oct)
  const tt = timeTicks(d0 * DAY_MS, S[n - 1][0] * DAY_MS, phone ? 4 : 7);
  let lastRight = -Infinity;
  for (const tk of tt) {
    const half = textWidth(tk.label, 11) / 2;
    const tx = Math.max(m.l + half, Math.min(W - m.r - half, x(tk.t / DAY_MS)));
    if (tx - half < lastRight + 8) continue;
    lastRight = tx + half;
    nodes.push({ t: "text", x: r1(tx), y: H - 6, s: tk.label, c: "t-tick", a: "middle" });
  }

  // one hit per day: the crosshair, a dot in the day's class colour and the day's numbers
  const slot = Math.max(dayPx, 1);
  const hits: Hit[] = S.map((d, i) => {
    const [day, close, value, cls] = d;
    const today = input.partial && i === n - 1;
    const cx = r1(x(day));
    const cy = r1(y(close));
    return {
      key: `d${i}`,
      x: r1(x(day) - slot / 2),
      y: m.t,
      w: r1(slot),
      h: PH,
      cx,
      cy,
      dots: [{ x: cx, y: cy, c: `snt-h${cls}` }],
      tip: {
        value: usdPrice(close),
        name: today ? `${dayDate(day)}, BTC last price (day in progress)` : `${dayDate(day)}, BTC close (UTC day)`,
        rows: [{ a: `${value} ${FNG_CLASSES[cls]}`, b: "Fear & Greed" }],
      },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: m.t + PH } };
}

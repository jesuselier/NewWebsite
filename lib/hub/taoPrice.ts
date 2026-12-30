// The free price page's numbers (joinswarm.ai/, Dec 28, 2026; Jesus: "just have the page be a general Bittensor price
// watch", "to look like the gamma, burn pages"; design-lab/landing/HUB-NOTES.md "Dec 28, 2026"). Pure: type-only imports
// besides the subnet charts' own spans. Every candle is Hyperliquid's (TAO's perpetual), and MEXC's before Feb 19, 2024.
import { DAY, HOUR, startOf, type SubCandle } from "./subnetCandles.ts";

export type TaoRange = "1d" | "7d" | "30d" | "90d" | "1y" | "all";
/** The chart's ranges, as the subnet charts' (subnetCandles.ts CANDLE_RANGES) and two longer ones. `span` 0: everything. */
export const TAO_RANGES: readonly { key: TaoRange; label: string; short?: string; span: number; step: number; each: string; words: string; every: number }[] = [
  { key: "1d", label: "24 hours", short: "24H", span: DAY, step: HOUR, each: "1 hour", words: "the last 24 hours", every: 6 },
  { key: "7d", label: "7 days", short: "7D", span: 7 * DAY, step: 4 * HOUR, each: "4 hours", words: "the last 7 days", every: 12 },
  { key: "30d", label: "30 days", short: "30D", span: 30 * DAY, step: 12 * HOUR, each: "12 hours", words: "the last 30 days", every: 14 },
  { key: "90d", label: "90 days", short: "90D", span: 90 * DAY, step: DAY, each: "1 day", words: "the last 90 days", every: 21 },
  { key: "1y", label: "1 year", short: "1Y", span: 365 * DAY, step: 7 * DAY, each: "1 week", words: "the last year", every: 13 },
  { key: "all", label: "All", span: 0, step: 28 * DAY, each: "4 weeks", words: "since Mar 2023", every: 13 },
];

/** One reading of a market: start, open, high, low, close. */
export type Bar = readonly [t: number, o: number, h: number, l: number, c: number];
/** One of the share picture's candles (api/hub/tao/card). */
export type ArtBar = [o: number, h: number, l: number, c: number];

/** Hourly or daily candles put together into longer ones, from `from` on; a gap stays a gap. */
export function joinBars(bars: readonly Bar[], step: number, from: number): SubCandle[] {
  const out: SubCandle[] = [];
  for (const [t, o, h, l, c] of bars) {
    const at = startOf(t, step);
    if (at < startOf(from, step)) continue;
    const last = out[out.length - 1];
    if (last && last[0] === at) {
      last[2] = Math.max(last[2], h);
      last[3] = Math.min(last[3], l);
      last[4] = c;
    } else out.push([at, o, h, l, c, null]);
  }
  return out;
}

/** The price `span` ago: the open of the bar it falls in, or null when that bar is not there. */
export function priceAgo(bars: readonly Bar[], span: number, step: number, now: number): number | null {
  const at = now - span;
  for (let i = bars.length - 1; i >= 0; i--) {
    const [t, o, , , c] = bars[i];
    if (t > at) continue;
    if (at - t >= 2 * step) return null;
    // between the hour's open and close, by the clock
    return step <= HOUR ? o + (c - o) * Math.min(1, (at - t) / step) : o;
  }
  return null;
}

/** The highest and lowest price since `from`. */
export function rangeOf(bars: readonly Bar[], from: number): { hi: number; lo: number } | null {
  let hi = -Infinity;
  let lo = Infinity;
  for (const [t, , h, l] of bars) {
    if (t < from) continue;
    hi = Math.max(hi, h);
    lo = Math.min(lo, l);
  }
  return hi > 0 && lo < Infinity ? { hi, lo } : null;
}

/**
 * A chart's candles brought up to the live feed's hourly ones: the last candle takes in the highs and lows since the page
 * was made, and the ones that have started since are added. Past a gap nothing is.
 */
export function withBars(c: readonly SubCandle[] | null, step: number, bars: readonly Bar[] | null | undefined): readonly SubCandle[] | null {
  // an hour's highest is in none of its minutes that we could name
  if (!c?.length || !bars?.length || step < HOUR) return c;
  const out = [...c];
  for (const [t, o, h, l, close] of joinBars(bars, step, c[c.length - 1][0])) {
    const last = out[out.length - 1];
    if (t === last[0]) out[out.length - 1] = [t, last[1], Math.max(last[2], h), Math.min(last[3], l), close, last[5]];
    else if (t - last[0] === step) out.push([t, o, h, l, close, null]);
  }
  return out;
}

/** The last 24 hours' highest and lowest: the live feed's candles once it has them, else the page's own. */
export function dayRange(server: { hi: number; lo: number }, bars: readonly Bar[] | null, now: { usd: number; at: number }): { hi: number; lo: number } {
  const r = (bars && rangeOf(bars, now.at - DAY)) ?? server;
  return { hi: Math.max(r.hi, now.usd), lo: Math.min(r.lo, now.usd) };
}

/** Every range's candles; null where there is too little to draw. */
export function taoCharts(hours: readonly Bar[], days: readonly Bar[], now: number): Record<TaoRange, SubCandle[] | null> {
  const s5 = (x: number) => Number(x.toPrecision(6));
  return Object.fromEntries(
    TAO_RANGES.map((r) => {
      const long = r.span === 0 || r.span > 92 * DAY;
      const bars = joinBars(long ? days : hours, r.step, r.span ? now - r.span : 0);
      return [r.key, bars.length >= 12 ? bars.map((b) => b.map((v, i) => (v === null || i === 0 ? v : s5(v))) as SubCandle) : null];
    }),
  ) as Record<TaoRange, SubCandle[] | null>;
}

/** TAO's market cap: the price times every TAO that exists. */
export const capOf = (usd: number, issued: number | null): number | null => (issued === null ? null : usd * issued);

/** A price in its two parts for the headline: "$246" and ".31". */
export function dollars(x: number): { int: string; frac: string; len: number } {
  const s = x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const [int, frac] = s.split(".");
  return { int, frac: `.${frac}`, len: s.length + 1 };
}

/** What the price page shows of TAO (lib/hub/sources-price.ts getPrice). */
export type PriceView = {
  usd: number;
  /** When the price was read (ms). */
  at: number;
  /** The prices the changes count from; null: not known. */
  ago: { day: number; week: number | null; month: number | null };
  /** The last 24 hours' highest and lowest. */
  hi: number;
  lo: number;
  issued: number | null;
  charts: Record<TaoRange, SubCandle[] | null>;
  /** The art's candles: the last weeks by day, then the last 24 hours. */
  art: ArtBar[];
};

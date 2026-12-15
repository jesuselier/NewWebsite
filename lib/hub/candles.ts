// Hyperliquid candles (BUILD-SPEC 7.5 TAO price, and the BTC daily closes of the sentiment chart). Pure: type-only
// imports.
//
// - parseCandles: runs INSIDE the cached reads (hub-hl-tao-1d-v1, hub-hl-btc-1d-v3). Built by the foundation stage;
//   its output shape (Candle in lib/hub/types.ts) is what the cache holds.
// - Ranges, stats, the candle-or-line rule and the halving lookup: render time, owned by the Bittensor section.
// - withEarlyCandles: server time (BittensorSection.tsx TaoPanel), MEXC's daily candles from the committed seed
//   (lib/hub/taoEarly.ts, passed in, never imported here) put in front of Hyperliquid's, so ALL starts on Mar 4, 2023.
import type { Candle } from "./types";

class BadData extends Error {
  constructor(message: string) {
    super(`candles: ${message}`);
    this.name = "BadData";
  }
}

const n = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);

/**
 * `POST /info {type:"candleSnapshot"}` -> [t, o, h, l, c, v][] as numbers, oldest first. Throws BadData (so the last
 * good entry is served) on anything that is not a real candle: no rows, a time that does not increase, a value that is
 * not finite or below 0, a high under the open or close, a low over them.
 */
export function parseCandles(raw: unknown): Candle[] {
  if (!Array.isArray(raw) || !raw.length) throw new BadData("no candles");
  const out: Candle[] = [];
  let last = -Infinity;
  for (const row of raw) {
    if (typeof row !== "object" || row === null) throw new BadData("a candle is not an object");
    const r = row as Record<string, unknown>;
    const t = n(r.t);
    const o = n(r.o);
    const h = n(r.h);
    const l = n(r.l);
    const c = n(r.c);
    const v = n(r.v);
    if (![t, o, h, l, c, v].every(Number.isFinite)) throw new BadData(`a candle at ${String(r.t)} has a value that is not a number`);
    if (!(t > last)) throw new BadData(`candle times do not increase at ${t}`);
    if (o <= 0 || c <= 0 || l <= 0 || v < 0) throw new BadData(`a candle at ${t} has a price at or below 0`);
    if (h < Math.max(o, c) || l > Math.min(o, c)) throw new BadData(`a candle at ${t} has its high or low on the wrong side`);
    last = t;
    out.push([t, o, h, l, c, v]);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// Render time (Bittensor section): ranges, stats, the candle-or-line rule and the halving lookup. Pure, no DOM.

/** The TAO price and TAO vs BTC panels' ranges and their default: one set for both (Jesus, Dec 15, 2026: "tao price & tao
 * vs btc should be the same"; lib/hub/charts/taoBtc.ts takes these). 1Y as TAO DCA and Bitcoin sentiment open on. */
export type TaoRange = "30D" | "90D" | "1Y" | "ALL";
export const TAO_RANGES: TaoRange[] = ["30D", "90D", "1Y", "ALL"];
export const TAO_DEFAULT_RANGE: TaoRange = "1Y";

export const DAY_MS = 86_400_000;
/** Days in each range, counted back from the latest candle (today's, in progress, is day 1). */
export const RANGE_DAYS: Record<TaoRange, number> = { "30D": 30, "90D": 90, "1Y": 365, ALL: Infinity };
/** A candle body narrower than this is unreadable: the chart draws the close as a line instead (PALETTE.md). */
export const MIN_BODY_PX = 7;
/** The widest body drawn, and the body's share of its day slot. */
export const MAX_BODY_PX = 16;
export const BODY_SHARE = 0.72;

/**
 * The candles of a range, ending with the latest (today's, in progress): every candle that opened within the last
 * N days of the latest one (by time, so a missing day never pulls in an older one). ALL is a copy of every candle.
 */
export function sliceRange(candles: Candle[], range: TaoRange): Candle[] {
  if (!candles.length) return [];
  const days = RANGE_DAYS[range];
  if (!Number.isFinite(days)) return candles.slice();
  const from = candles[candles.length - 1][0] - (days - 1) * DAY_MS;
  let i = candles.length;
  while (i > 0 && candles[i - 1][0] >= from) i--;
  return candles.slice(i);
}

/** Range change (last close / first open - 1), high and low (wicks) with their days. */
export type RangeStats = { change: number; high: number; highT: number; low: number; lowT: number };
export function rangeStats(candles: Candle[]): RangeStats {
  if (!candles.length) throw new BadData("no candles in the range");
  let high = -Infinity;
  let highT = 0;
  let low = Infinity;
  let lowT = 0;
  for (const [t, , h, l] of candles) {
    if (h > high) {
      high = h;
      highT = t;
    }
    if (l < low) {
      low = l;
      lowT = t;
    }
  }
  return { change: candles[candles.length - 1][4] / candles[0][1] - 1, high, highT, low, lowT };
}

/**
 * Candles when the body (min(16, slot x 0.72)) is at least 7 px, else the close line: the threshold is a slot of
 * 7 / 0.72 = 9.72 px (90 days need a plot of about 875 px).
 */
export function candleMode(slotPx: number): { mode: "candles" | "line"; bodyW: number } {
  const bodyW = Math.min(MAX_BODY_PX, Math.max(0, slotPx) * BODY_SHARE);
  return { mode: bodyW >= MIN_BODY_PX - 1e-9 ? "candles" : "line", bodyW };
}

/**
 * The candle whose UTC day holds `ts` (the halving line: block 7,103,975 at 13:31 UTC is drawn on Dec 15, 2025), or
 * -1 when `ts` is before the first candle opened or after the last one closed. With a missing day, the latest candle
 * that opened on or before `ts`.
 */
export function indexAtOrAfter(candles: Candle[], ts: number): number {
  if (!candles.length || !Number.isFinite(ts)) return -1;
  if (ts < candles[0][0] || ts >= candles[candles.length - 1][0] + DAY_MS) return -1;
  let lo = 0;
  let hi = candles.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (candles[mid][0] <= ts) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

// ------------------------------------------------------------------------------------------------------------------
// Render time (TAO price, Dec 14, 2026): the record close and the moving averages. Closes only: a daily close is the
// price every venue agrees on at 00:00 UTC, where a wick can be one venue's squeeze (Hyperliquid's $786.61 high of Apr
// 11, 2024 is 3.8% above the all venue high; its highest close falls on the all venue record day).

/**
 * The highest daily close over completed days: with `partial` the last candle is today's and still open, so its close
 * is the latest price, not a close, and is left out. On a tie the earliest day. null with no completed day.
 */
export function highestClose(candles: Candle[], partial: boolean): { t: number; close: number } | null {
  const n = partial ? candles.length - 1 : candles.length;
  let best: { t: number; close: number } | null = null;
  for (let i = 0; i < n; i++) if (!best || candles[i][4] > best.close) best = { t: candles[i][0], close: candles[i][4] };
  return best;
}

/**
 * A simple moving average of `n` values at each index: the mean of the value there and the n - 1 before it, null
 * until n values exist or when any of them is missing. `upTo`: the values from this index on are not closes (today's
 * open candle) and take the average at the index before it, so the line holds still while the price moves.
 */
export function movingAverage(values: (number | null)[], n: number, upTo = values.length): (number | null)[] {
  const out: (number | null)[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i >= upTo) {
      out.push(i > 0 ? out[i - 1] : null);
      continue;
    }
    if (i < n - 1) {
      out.push(null);
      continue;
    }
    let sum = 0;
    let ok = true;
    for (let j = i - n + 1; j <= i; j++) {
      const v = values[j];
      if (v === null || !Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v;
    }
    out.push(ok ? sum / n : null);
  }
  return out;
}

/** The 50 and 200 day simple moving averages of the daily closes, one value per candle (today's open one at
 * yesterday's averages). */
export function closeAverages(candles: Candle[], partial: boolean): { d50: (number | null)[]; d200: (number | null)[] } {
  const closes = candles.map((k) => k[4]);
  const upTo = partial ? candles.length - 1 : candles.length;
  return { d50: movingAverage(closes, 50, upTo), d200: movingAverage(closes, 200, upTo) };
}

/**
 * Where the fast average last crossed the slow one: the first index of the current run in which one stays under (or
 * over) the other, and which side. Indices where either is missing or they are equal are skipped. null when they are
 * never both known.
 */
export function lastCross(fast: (number | null)[], slow: (number | null)[], upTo = fast.length): { i: number; under: boolean } | null {
  let start = -1;
  let under: boolean | null = null;
  for (let i = 0; i < Math.min(upTo, fast.length, slow.length); i++) {
    const a = fast[i];
    const b = slow[i];
    if (a === null || b === null || a === b) continue;
    const u = a < b;
    if (u !== under) {
      under = u;
      start = i;
    }
  }
  return under === null ? null : { i: start, under };
}

// ------------------------------------------------------------------------------------------------------------------
// Server time (TAO price, Dec 15, 2026): the seed's MEXC candles in front of Hyperliquid's, so ALL starts on Mar 4, 2023.

/**
 * TAO's daily candles from before Hyperliquid listed it, one a UTC day from `d0` (whole days since Jan 1, 1970), as
 * parallel arrays: lib/hub/taoEarly.ts, MEXC spot TAO/USDT with USDT as $1, passed in by the server so the seed never
 * ships in the browser's script.
 */
export type EarlyCandles = {
  d0: number;
  o: readonly number[];
  h: readonly number[];
  l: readonly number[];
  c: readonly number[];
  v: readonly number[];
};

/**
 * Hyperliquid's daily candles with earlier ones put in front (the TAO price panel's ALL, as TAO DCA's withEarly and TAO
 * vs BTC's taoBtcSeries do for closes; Jesus, Dec 15, 2026: "tao price & tao vs btc should be the same"): every day of
 * `early` before Hyperliquid's first candle that is a whole candle by parseCandles' rules (a day that is not is left
 * out, never guessed), then Hyperliquid's own candles, unchanged. Hyperliquid wins on any overlap: an early day on or
 * after its first candle is never used. Each day once, oldest first. `h0`: the open time (ms) of Hyperliquid's first
 * candle when an early candle was put in front, else null (and the candles as they are).
 */
export function withEarlyCandles(candles: Candle[], early: EarlyCandles): { candles: Candle[]; h0: number | null } {
  if (!candles.length || !Number.isInteger(early.d0)) return { candles, h0: null };
  const first = candles[0][0];
  const pre: Candle[] = [];
  for (let i = 0; i < early.c.length && (early.d0 + i) * DAY_MS < first; i++) {
    const [o, h, l, c, v] = [early.o[i], early.h[i], early.l[i], early.c[i], early.v[i]];
    if (![o, h, l, c, v].every((x) => typeof x === "number" && Number.isFinite(x))) continue;
    if (o <= 0 || c <= 0 || l <= 0 || v < 0 || h < Math.max(o, c) || l > Math.min(o, c)) continue;
    pre.push([(early.d0 + i) * DAY_MS, o, h, l, c, v]);
  }
  return pre.length ? { candles: [...pre, ...candles], h0: first } : { candles, h0: null };
}

// Hyperliquid candles (BUILD-SPEC 7.5 TAO price, and the BTC and ETH daily closes). Pure: type-only
// imports.
//
// - parseCandles: runs INSIDE the cached reads (hub-hl-tao-1d-v1, hub-hl-btc-1d-v3). Built by the foundation stage;
//   its output shape (Candle in lib/hub/types.ts) is what the cache holds.
// - Ranges, stats, how many days a candle covers and the halving lookup: render time, owned by the Bittensor section.
// - withEarlyCandles: server time (BittensorSection.tsx TaoPanel), MEXC's daily candles from the committed seed
//   (lib/hub/taoEarly.ts, passed in, never imported here) put in front of Hyperliquid's, so ALL starts on Mar 4, 2023.
import { startOf } from "./subnetCandles.ts";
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
// Render time (Bittensor section): ranges, stats, how many days a candle covers and the halving lookup. Pure, no DOM.

/** The TAO price and TAO vs BTC panels' ranges and their default: one set for both (Jesus, Dec 15, 2026: "tao price & tao
 * vs btc should be the same"; lib/hub/charts/taoBtc.ts takes these). 1Y as TAO DCA opens on. */
export type TaoRange = "30D" | "90D" | "1Y" | "ALL";
export const TAO_RANGES: TaoRange[] = ["30D", "90D", "1Y", "ALL"];
export const TAO_DEFAULT_RANGE: TaoRange = "1Y";

export const DAY_MS = 86_400_000;
/** Days in each range, counted back from the latest candle (today's, in progress, is day 1). */
export const RANGE_DAYS: Record<TaoRange, number> = { "30D": 30, "90D": 90, "1Y": 365, ALL: Infinity };
/** How many days one candle may cover, and the narrowest body that still reads as one: on a long range or a phone a candle
 * takes in more days instead of turning into a line (Jesus: "use actual candlesticks"; Jan 2, 2027). */
export const CANDLE_DAYS: readonly number[] = [1, 3, 7, 14, 28];
export const MIN_BODY_PX = 4;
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

/** The fewest days a candle has to cover for its body to have MIN_BODY_PX, with `slotPx` for a day; and that body's width. */
export function candleDays(slotPx: number): { days: number; bodyW: number } {
  const body = (days: number) => Math.min(MAX_BODY_PX, Math.max(0, slotPx) * days * BODY_SHARE);
  const days = CANDLE_DAYS.find((d) => body(d) >= MIN_BODY_PX - 1e-9) ?? CANDLE_DAYS[CANDLE_DAYS.length - 1];
  return { days, bodyW: body(days) };
}

/** A candle of one or more days: the candle, its volume all of theirs, and the places of its first and last day in the list it was made from. */
export type DayCandle = { k: Candle; from: number; to: number };
/** Daily candles put together into ones of `days` days, by the calendar (weeks from their Monday); none across `joint`, where one market's prices end and the other's begin. */
export function joinDays(S: readonly Candle[], days: number, joint: number | null = null): DayCandle[] {
  const out: DayCandle[] = [];
  let was = "";
  S.forEach((k, i) => {
    const [t, , h, l, c, v] = k;
    const key = `${days === 1 ? t : startOf(t, days * DAY_MS)} ${joint !== null && t < joint}`;
    if (key !== was) out.push({ k: [...k] as Candle, from: i, to: i });
    else {
      const last = out[out.length - 1];
      last.k = [last.k[0], last.k[1], Math.max(last.k[2], h), Math.min(last.k[3], l), c, last.k[5] + v];
      last.to = i;
    }
    was = key;
  });
  return out;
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

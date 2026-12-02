// Hyperliquid candles (BUILD-SPEC 7.1 price paths and 7.5 TAO price). Pure: type-only imports.
//
// - parseCandles / closesOf: run INSIDE the cached reads (hub-hl-paths-v1, hub-hl-tao-1d-v1). Built by the foundation
//   stage; their output shapes (Candle, PathPoint in lib/hub/types.ts) are what the cache holds.
// - Ranges, stats, the candle-or-line rule and the halving lookup: render time, owned by the Bittensor section.
import type { Candle, PathPoint } from "./types";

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

/** [t, close] pairs for a price path. */
export function closesOf(candles: Candle[]): PathPoint[] {
  return candles.map((k) => [k[0], k[4]]);
}

// ------------------------------------------------------------------------------------------------------------------
// Render time (Bittensor section): ranges, stats, the candle-or-line rule and the halving lookup. Pure, no DOM.

export type TaoRange = "30D" | "90D" | "1Y" | "ALL";
export const TAO_RANGES: TaoRange[] = ["30D", "90D", "1Y", "ALL"];
export const TAO_DEFAULT_RANGE: TaoRange = "90D";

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

// The month open: the TAO price panel's "This month". Pure maths on UTC days and prices: no dates are read here, every
// "now" comes in as an argument. Its only run-time import is the hub's own pure candle module, by its .ts path (the
// tests load it with Node's type stripping).
import { DAY_MS } from "./candles.ts";
import type { Candle } from "./types";

/** A month's open: [the UTC day of its first day (whole days since Jan 1, 1970), the open of that day's candle]. */
export type MonthOpen = [day: number, open: number];

/** The UTC day number of the first day of the month `ms` falls in (the month turns at 00:00 UTC). */
export function monthStartDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS;
}

/** True when a UTC day number is the first day of its month. */
export function isMonthStart(day: number): boolean {
  return new Date(day * DAY_MS).getUTCDate() === 1;
}

/**
 * Daily candles -> the open of every month's first day, oldest first: only a candle that starts at 00:00 UTC on the
 * 1st and traded (volume above 0). A month whose first day is missing has no open, never the next day's.
 */
export function monthOpens(candles: Candle[]): MonthOpen[] {
  const out: MonthOpen[] = [];
  for (const k of candles) {
    if (!(k[5] > 0) || k[0] % DAY_MS !== 0) continue;
    const day = k[0] / DAY_MS;
    if (isMonthStart(day)) out.push([day, k[1]]);
  }
  return out;
}

/** The open of the month `ms` falls in, or null when that month's first day is not in `opens` (yet). */
export function monthOpenAt(opens: readonly MonthOpen[], ms: number): MonthOpen | null {
  const day = monthStartDay(ms);
  for (let i = opens.length - 1; i >= 0; i--) {
    if (opens[i][0] === day) return opens[i];
    if (opens[i][0] < day) break;
  }
  return null;
}

/**
 * The same with the candles themselves: in a month's first minutes its first candle is not read yet, and TAO, which never
 * stops trading, opens where the last day closed (Dec 31, 2026: the tile stood empty until the next read).
 */
export function monthOpenNow(candles: readonly Candle[], opens: readonly MonthOpen[], ms: number): MonthOpen | null {
  const had = monthOpenAt(opens, ms);
  const last = candles.at(-1);
  if (had || !last) return had;
  const day = monthStartDay(ms);
  return last[0] === (day - 1) * DAY_MS && ms < (day + 1) * DAY_MS && last[4] > 0 ? [day, last[4]] : null;
}

/** A change, a fraction: `px` against `from` (0.0123 = +1.23%); null when either is not a positive price. */
export function changeFrom(px: number | null | undefined, from: number | null | undefined): number | null {
  if (typeof px !== "number" || typeof from !== "number" || !(px > 0) || !(from > 0)) return null;
  return px / from - 1;
}

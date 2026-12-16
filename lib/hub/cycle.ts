// BTC cycle numbers (the Fear & Greed panel's three BTC tiles) and the month open (those tiles and the TAO price
// panel's "This month"). Pure maths on UTC days and prices: no dates are read here, every "now" comes in as an
// argument. Pure: its only run-time import is the hub's own pure candle module, by its .ts path (the tests load it with
// Node's type stripping).
//
// - monthOpens: runs INSIDE the BTC daily read (hub-hl-btc-1d-v3, lib/hub/sources-sentiment.ts); its output is what
//   the cache keeps beside the closes.
// - Everything else: render time, on the server (the server's BTC price) and in the browser (the live mid).
import { DAY_MS } from "./candles.ts";
import type { Candle } from "./types";

/** Bitcoin's fourth halving: block 840,000, mined on Apr 20, 2024 (UTC). A fixed fact of the chain. */
export const BTC_HALVING = { block: 840_000, day: Date.UTC(2024, 3, 20) / DAY_MS } as const;

/** A month's open: [the UTC day of its first day (whole days since Jan 1, 1970), the open of that day's candle]. */
export type MonthOpen = [day: number, open: number];
/** A daily close: [UTC day, close]. */
export type DayClose = [day: number, close: number];

/** The UTC day number (whole days since Jan 1, 1970) of a time in ms. */
export function utcDayOf(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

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
 * 1st and traded (volume above 0; Hyperliquid's BTC days before Feb 26, 2023 are filled in with no volume). A month
 * whose first day is missing has no open, never the next day's.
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

/** Whole UTC days from `day` to the UTC day of `ms` (the halving's own day is day 0). */
export function daysSince(day: number, ms: number): number {
  return utcDayOf(ms) - day;
}

/**
 * The highest daily close, over closed days only: with `partial` the last day is today's and still open, so its close
 * is the price at the read, not a close, and is left out. On a tie the earliest day. null with no closed day.
 */
export function recordClose(days: readonly DayClose[], partial: boolean): DayClose | null {
  const n = partial ? days.length - 1 : days.length;
  let best: DayClose | null = null;
  for (let i = 0; i < n; i++) if (!best || days[i][1] > best[1]) best = [days[i][0], days[i][1]];
  return best;
}

/** A change, a fraction: `px` against `from` (0.0123 = +1.23%); null when either is not a positive price. */
export function changeFrom(px: number | null | undefined, from: number | null | undefined): number | null {
  if (typeof px !== "number" || typeof from !== "number" || !(px > 0) || !(from > 0)) return null;
  return px / from - 1;
}

/** A price and when it was read (ms). */
export type PriceAt = { px: number; at: number };

export type CycleNumbers = {
  /** Whole UTC days since the halving's day, at `at`. */
  sinceHalving: number;
  /** BTC now against the record close, a fraction, with that close; null without a price or a closed day. */
  record: { change: number; close: DayClose } | null;
  /** BTC now against this month's open (the month of the price's time), with that open; null without either. */
  month: { change: number; open: MonthOpen } | null;
};

/**
 * The three BTC cycle numbers at one instant: the price's own time when there is a price (so the month and the day
 * count are the price's), else `fallbackAt` (the page's render time) for the day count alone.
 */
export function cycleNumbers(now: PriceAt | null, record: DayClose | null, opens: readonly MonthOpen[], fallbackAt: number): CycleNumbers {
  const at = now ? now.at : fallbackAt;
  const rc = now && record ? changeFrom(now.px, record[1]) : null;
  const open = now ? monthOpenAt(opens, now.at) : null;
  const mc = now && open ? changeFrom(now.px, open[1]) : null;
  return {
    sinceHalving: daysSince(BTC_HALVING.day, at),
    record: rc !== null && record ? { change: rc, close: record } : null,
    month: mc !== null && open ? { change: mc, open } : null,
  };
}

/** "Sources and method" in the footer, the BTC cycle tiles' lines. Plain words, no dashes. */
export const CYCLE_DEFINITIONS: { term: string; text: string }[] = [
  { term: "Since halving", text: "Whole UTC days since Bitcoin's fourth halving, block 840,000, on Apr 20, 2024." },
  {
    term: "From record close",
    text: "BTC now against the highest UTC daily close of Hyperliquid's BTC perpetual, traded days from Feb 26, 2023, today's open day left out.",
  },
  { term: "This month", text: "BTC now against the open of this UTC month's first daily candle on Hyperliquid; the month turns at 00:00 UTC." },
  { term: "BTC now", text: "Hyperliquid's BTC mid as of the page's last refresh, and every few seconds while the page is open." },
];

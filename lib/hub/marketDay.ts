// A subnet's past day next to its usual one (Dec 29, 2026, from the clarity audit): a number alone says little, so its
// volume stands beside a normal day's, what was bought beside what was sold, and its price between its own low and high.
// All of it from readings the site already has. Pure.
import { DAY, foldCandles, type Point, type SubCandle } from "./subnetCandles.ts";

/** Under this much traded in a day a move is a few trades, not a crowd. */
export const LOW_VOLUME_USD = 25_000;
/** `vol`: TAO traded in the past day. Null: the volume or TAO's price is not known. */
export const lowVolume = (vol: number | null, taoUsd: number | null): boolean | null => (vol === null || taoUsd === null ? null : vol * taoUsd < LOW_VOLUME_USD);

const DAYS = 30;
const LEAST = 7;
/** What a normal day trades, in TAO: the middle one of the last 30 full days. Days the counter was not read on are left
 * out; null: under a week of them. The middle and not the average, so one wild day does not move it. */
export function usualDay(points: readonly Point[], now: number): number | null {
  const today = Math.floor(now / DAY) * DAY;
  const days = foldCandles(points, DAY, today - DAYS * DAY, today - 1).flatMap((c) => (c[5] !== null && c[5] > 0 ? [c[5]] : [])).sort((a, b) => a - b);
  if (days.length < LEAST) return null;
  const mid = days.length >> 1;
  return days.length % 2 ? days[mid] : (days[mid - 1] + days[mid]) / 2;
}

/** Today's volume as so many normal days (5.3); null: not known. */
export const timesUsual = (vol: number | null, usual: number | null): number | null => (vol === null || !usual ? null : Number((vol / usual).toPrecision(2)));
/** From this many normal days on it is worth a word in a list. */
export const BUSY = 2;
/** "5.3x", "12x" */
export const timesText = (x: number): string => `${x >= 10 ? Math.round(x) : Number(x.toFixed(1))}x`;
/** "5.3x a normal day", "A normal day" */
export const usualWords = (x: number): string => (x >= 0.75 && x < 1.3 ? "A normal day" : `${timesText(x)} a normal day`);

/** What people bought and sold in the past day, in TAO. `vol`: everything traded. `flow`: bought minus sold, people's own
 * trades only. `chain`: what Bittensor itself buys with emissions in a day, which is in `vol` and nobody's trade. Null:
 * one of them is not known, or they do not add up, or the chain's own buys are most of it. */
export function sidesOf(vol: number | null, flow: number | null, chain: number | null): { bought: number; sold: number } | null {
  if (vol === null || flow === null || chain === null) return null;
  const people = vol - chain;
  if (people <= 0 || people < vol / 2 || Math.abs(flow) > people) return null;
  return { bought: (people + flow) / 2, sold: (people - flow) / 2 };
}

/** Where a price stands between the lowest and the highest of its candles: `at` from 0 (the low) to 1, `under`: how far under the high (0.34). */
export type Range = { low: number; high: number; at: number; under: number };
export function rangeOf(candles: readonly SubCandle[] | null, now: number | null): Range | null {
  if (!candles?.length || now === null || !(now > 0)) return null;
  const low = Math.min(now, ...candles.map((c) => c[3]));
  const high = Math.max(now, ...candles.map((c) => c[2]));
  return high > low ? { low, high, at: (now - low) / (high - low), under: 1 - now / high } : null;
}

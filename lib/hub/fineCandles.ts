// Candles of a minute and of half an hour (Dec 30, 2026; Jesus: "all subnets should have 1m, 30m, 1h, 4h, 1d, 30d, 1w
// timeframes"). Pure. The server reads every subnet's price some ten minutes apart, which is no candle of a minute, so
// the browser of the member who looks at one reads that subnet's pool from Bittensor's public node itself
// (terminal/_components/fine.ts): real prices at real blocks, never one made up between two of them.
//   the last block before every minute (or half hour)   its price, and the counter of all TAO traded in the pool so far
//   the blocks in between                               the price at each, where that counter says somebody traded
// The chain itself buys a little of most tokens in every block, less than QUIET: a stretch where the counter rose no
// more than that moved the price by nothing anyone would see, so its minutes are flat because the pool stood still. A
// minute whose block was not read has no candle: a gap, not a flat one.
import { DAY, foldCandles, MINUTE, startOf, type Point, type SubCandle } from "./subnetCandles.ts";
import type { Bar } from "./taoPrice.ts";

export const BLOCK = 12_000;
/** TAO a block. The most the chain itself bought was 0.06 (nine pools, Dec 30, 2026). */
const QUIET = 0.1;
/** Half hours are drawn from prices this many blocks apart, as the server's own readings are. */
const TEN_MINUTES = 50;
/** The candle still open gets what was traded in it this often. */
const COUNT_AGAIN = 2 * MINUTE;
/** How far back each length can be dragged. */
export const fineBack = (step: number): number => (step === MINUTE ? DAY : 14 * DAY);

/** One block of one pool: when it was made, the price in TAO, and the TAO traded so far. Null: not read. */
export type Read = { t: number; p: number | null; v: number | null };
export type Reads = ReadonlyMap<number, Read>;
/** A block to be read, for its price alone or for the counter too. */
export type Need = { b: number; t: number; v: boolean };
export type Head = { b: number; t: number };

/** The last block before `t`, counted from one whose time is known: a block is 12 seconds. */
export const blockBefore = (from: Head, t: number): number => from.b - Math.floor((from.t - t) / BLOCK) - 1;

/**
 * What is still to be read for the candles from `from` on, the newest first: the block before each candle's start, and
 * once those are there, the ones in between that matter. `near`: when the server read the price itself; a half hour with
 * two of those in it needs no more.
 */
export function needs(reads: Reads, head: Head, step: number, from: number, near: readonly number[]): Need[] {
  const out: Need[] = [];
  const need = (b: number, t: number, v: boolean) => {
    const was = reads.get(b);
    if (!was || was.p === null || (v && was.v === null)) out.push({ b, t, v });
  };
  let counted = -Infinity;
  for (const r of reads.values()) if (r.v !== null) counted = Math.max(counted, r.t);
  if (step > MINUTE && head.t - counted >= COUNT_AGAIN) need(head.b, head.t, true);
  let after: { b: number; r: Read } | null = null;
  for (let edge = startOf(head.t, step); edge >= from; edge -= step) {
    const b = blockBefore(head, edge);
    need(b, head.t - (head.b - b) * BLOCK, true);
    const r = reads.get(b);
    const by = step === MINUTE ? 1 : TEN_MINUTES;
    // the blocks since the one before the running candle come in as they are made
    if (r && after && (step === MINUTE ? r.v !== null && after.r.v !== null && after.r.v - r.v > QUIET * (after.b - b) : near.filter((t) => t >= edge && t < edge + step).length < 2))
      for (let k = after.b - by; k > b; k -= by) need(k, r.t + ((after.r.t - r.t) * (k - b)) / (after.b - b), false);
    after = r ? { b, r } : null;
  }
  return out;
}

/** What one TAO cost at any time: between the times it is known, by the clock; after them, the last; before them, not known. */
export function rateOf(known: readonly (readonly [t: number, usd: number])[]): (t: number) => number | null {
  return (t) => {
    let [lo, hi] = [0, known.length - 1];
    if (hi < 0 || t < known[0][0]) return null;
    if (t >= known[hi][0]) return known[hi][1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (known[mid][0] <= t) lo = mid;
      else hi = mid;
    }
    const [a, b] = [known[lo], known[hi]];
    return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
  };
}
/** The same from TAO's own candles, each from its open to its close. */
export const ratesOf = (bars: readonly Bar[], step: number): (readonly [t: number, usd: number])[] => bars.flatMap(([t, o, , , c]) => [[t, o] as const, [t + step - 1, c] as const]);

const s6 = (x: number) => Number(x.toPrecision(6));
/** Every candle of `step` ms there is in the blocks read and the server's own readings. `rate`: what one TAO cost then (1 for prices in TAO). */
export function fineCandles(reads: Iterable<Read>, near: readonly { t: number; p: number }[], step: number, rate: (t: number) => number | null): SubCandle[] {
  const points = [...near.map(({ t, p }) => ({ t, p, v: null })), ...reads].flatMap(({ t, p, v }): Point[] => {
    const r = p === null ? null : rate(t);
    return r === null ? [] : [[t, p! * r, v]];
  }).sort((a, b) => a[0] - b[0]);
  if (!points.length) return [];
  // the first reading is what the first whole candle opens at
  const from = startOf(points[0][0], step) + step;
  return foldCandles(points, step, from, points[points.length - 1][0], rate).map((k) => k.map((x, i) => (x === null || i === 0 ? x : s6(x))) as SubCandle);
}

// ---------- the node's own words

/** SubtensorModule.SubnetVolume: all TAO ever traded in a pool; a subnet's own key ends in its number. */
export const VOLUME = "0x658faa385070e074c85bf6b568cf05553c3226e141696000b4b239c65bc2b2b4";
export const PRICE_CALL = "SwapRuntimeApi_current_alpha_price";
/** Both count in billionths. */
export const taoOfRao = (x: bigint | null): number | null => (x === null ? null : Number(x) / 1e9);

// Sum of subnet prices: the alpha price of every subnet in TAO, added up, root (subnet 0) left out. Candlesticks over the
// last 24 hours to 90 days (Jesus, Jan 2, 2027: "this section too seems a bit messy"; until then one point a day on a
// thin line over 30 days). Every reading is a whole price list from one block, so no sum leaves a subnet out:
//   up to 90 days before the day it was made      sumHalves.json, three readings a half hour (scripts/build-half-seed.mjs)
//   since then                                    the subnet pages' own readings (sources-candles.ts), an hour apart, and
//                                                 ten minutes apart over the last day
//   now                                           the snapshot, and in the browser the chain's newest block (live.ts)
// Pure: run-time imports only from the hub's pure modules, by .ts path.
import { HALF, unpackHalves, type Halves } from "../halfHours.ts";
import { CANDLE_RANGES, enough, foldCandles, openAt, unpackPrice, unpackVol, type Point, type RangeKey, type Since, type SubCandle } from "../subnetCandles.ts";
import type { SubnetRow } from "../types";

/** The sum of a price list (TAO per alpha), added in whole rao so no float noise reaches the 4th decimal. */
export function sumOfPrices(prices: readonly (readonly [number, number])[]): { sum: number; n: number } {
  let rao = 0;
  for (const [, p] of prices) rao += Math.round(p * 1e9);
  return { sum: rao / 1e9, n: prices.length };
}

/** The snapshot's sum, or null when any subnet has no price (a sum never leaves one out) or there is none. */
export function snapshotSum(subnets: readonly SubnetRow[]): { sum: number; n: number } | null {
  if (!subnets.length || subnets.some((r) => r.priceTao === null || !Number.isFinite(r.priceTao) || r.priceTao < 0)) return null;
  return sumOfPrices(subnets.map((r) => [r.netuid, r.priceTao as number] as const));
}

/** One reading of every price: the sum, and the TAO traded in all pools since the last reading that counted it (null: not counted). */
export type SumRow = { t: number; sum: number; sold: number | null };

/** The packed readings after `from`, each added up. One that lacks a tenth of the subnets the fullest has is no sum. */
export function sumRows({ t, p, v }: Since, from: number): SumRow[] {
  const ids = Object.keys(p);
  const rows = t.flatMap((at, k) => {
    if (at <= from) return [];
    let [sum, n, sold, counted] = [0, 0, 0, false];
    for (const id of ids) {
      const x = unpackPrice(p[id], k);
      if (x !== null) [sum, n] = [sum + x, n + 1];
      const rise = unpackVol(v[id] ?? "", k);
      if (rise !== null) [sold, counted] = [sold + rise, true];
    }
    return [{ t: at, sum, n, sold: counted ? sold : null }];
  });
  const most = Math.max(0, ...rows.map((r) => r.n));
  return rows.filter((r) => r.n > 0 && r.n >= most * 0.9).map(({ t: at, sum, sold }) => ({ t: at, sum, sold }));
}

/** Every reading in one row, oldest first, with the count of all TAO traded so far. `rows` begin before or after the file ends. */
export function sumPoints(file: Halves, rows: readonly SumRow[]): Point[] {
  const { points, sold } = unpackHalves(file);
  let all = 0;
  const out = points.map(({ t, p }): Point => {
    const t0 = Math.floor(t / HALF) * HALF;
    // the last reading of a half hour stands a moment before its end: what was traded in it is known there
    const own = t - t0 > (HALF * 5) / 6 ? sold.get(t0) : undefined;
    if (own !== undefined) all += own;
    return [t, p, own === undefined ? null : all];
  });
  const end = (file.from + file.v.length / 2) * HALF;
  let was: number | null = null;
  for (const r of rows) {
    const since: number | null = was;
    if (r.sold !== null) was = r.t;
    if (r.t <= end) continue;
    // the first one after the file counts from before its end: its share from there on
    const share = r.sold === null ? null : since === null ? 0 : since < end ? (r.t - end) / (r.t - since) : 1;
    if (r.sold !== null) all += r.sold * share!;
    out.push([r.t, r.sum, share === null || (since === null && !out.length) ? null : all]);
  }
  return out;
}

export type SumNow = { t: number; sum: number; n: number };
export type SumView = {
  /** The newest sum. */
  now: SumNow;
  /** Each range's candles in TAO; null where there are too few. */
  charts: Record<RangeKey, SubCandle[] | null>;
  /** The sum each range started at, read as the subnets' own are (subnetCandles.ts openAt), or null. */
  opens: Record<RangeKey, number | null>;
};

/** The panel's candles and what its changes are measured from, or null without a reading. */
export function sumView(points: readonly Point[], now: SumNow): SumView | null {
  const all: readonly Point[] = now.t > (points.at(-1)?.[0] ?? 0) ? [...points, [now.t, now.sum, null]] : points;
  if (!all.length) return null;
  const s5 = (x: number | null) => (x === null ? null : Number(x.toPrecision(5)));
  const charts = CANDLE_RANGES.map((r) => {
    const c = foldCandles(all, r.step, now.t - r.span, now.t);
    return [r.key, enough(c, r) ? c.map(([t, ...x]) => [t, ...x.map(s5)] as SubCandle) : null] as const;
  });
  return { now, charts: Object.fromEntries(charts) as SumView["charts"], opens: Object.fromEntries(CANDLE_RANGES.map((r) => [r.key, openAt(all, r.span, now.t)])) as SumView["opens"] };
}

/**
 * The Subnet vol 24H tile (TAO hub B4, Dec 15, 2026): the subnet screener's Vol 24H column added up, the TAO swapped
 * through the subnets' pools in the 24 hours to the archive head (SubnetVolume's change, lib/hub/subnetFlows.ts; a
 * subnet registered after the 1D block reads "new" there and is not counted), exactly the numbers the column shows, and
 * how many subnets it adds. Null when no row has one: the tile is then left out, never n/a.
 */
export function subnetVolume(items: readonly { vol24h: number | null }[]): { tao: number; n: number } | null {
  let tao = 0;
  let n = 0;
  for (const it of items) {
    if (typeof it.vol24h !== "number" || !Number.isFinite(it.vol24h)) continue;
    tao += it.vol24h;
    n++;
  }
  return n ? { tao, n } : null;
}

/** "1.1351": a sum at 4 decimals, as the tile, the scale and the candles show it. */
export function sumText(x: number): string {
  return x.toFixed(4);
}

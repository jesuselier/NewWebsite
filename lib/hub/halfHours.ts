// Every subnet's half hours, for the Terminal's 30m chart (Jesus, Jan 1, 2027: "a Zils chart only has the last day of info
// on the 30m and I'm expecting to be able to scroll past further back"). Pure. Until then the server had the last day,
// and a member's browser read what is older from Bittensor's archive node itself, which stops a reader after about two
// days of them (and sooner one whose wallet it has just read). Now they are ours, in three rows that meet:
//   up to 90 days before the day it was made      files that never change (public/swarm/half, scripts/build-half-seed.mjs)
//   every whole day (UTC) since                  the store, a day at a time (sources-half.ts)
//   the last 28 hours                            the chart's own answer (terminal.ts ChartData.near)
// A half hour holds three prices, ten and twenty minutes into it and at the last block before it ends, and what was
// traded in it. So each candle opens where the one before it closed, and its volume is told to the block.
import { MINUTE, packPrice, packVol, unpackPrice, unpackVol, type SubCandle } from "./subnetCandles.ts";

export const HALF = 30 * MINUTE;
const TENTH = 10 * MINUTE;
/** `from`: half hours since 1970. Three prices in TAO and one amount for each, packed as the candles' seed is; blank: not known. */
export type Halves = { from: number; p: string; v: string };
export const halfFile = (v: string, n: number): string => `/swarm/half/${v}/${n}.json`;

/** One subnet's row, from the half hour `from` on; null: it has none. What is blank at its ends is left out. */
export function packHalves(from: number, rows: readonly { p: readonly (number | null)[]; v: number | null }[]): Halves | null {
  const known = (r: { p: readonly (number | null)[] }) => r.p.some((x) => x !== null && x > 0);
  const a = rows.findIndex(known);
  if (a < 0) return null;
  const z = rows.findLastIndex(known) + 1;
  const own = rows.slice(a, z);
  return { from: from + a, p: own.map((r) => [0, 1, 2].map((i) => packPrice(r.p[i] ?? null)).join("")).join(""), v: own.map((r) => packVol(r.v)).join("") };
}

/** The readings of a row, oldest first, and what was traded in TAO in each half hour (by when it began, ms). */
export function unpackHalves({ from, p, v }: Halves): { points: { t: number; p: number }[]; sold: Map<number, number> } {
  const points: { t: number; p: number }[] = [];
  const sold = new Map<number, number>();
  for (let i = 0; 9 * i < p.length; i++) {
    const t0 = (from + i) * HALF;
    for (let j = 0; j < 3; j++) {
      const x = unpackPrice(p, 3 * i + j);
      // the last one a moment before the half hour ends: it is this one's close, and the next one opens there
      if (x !== null) points.push({ t: t0 + (j + 1) * TENTH - (j === 2 ? 6_000 : 0), p: x });
    }
    const x = unpackVol(v, i);
    if (x !== null) sold.set(t0, x);
  }
  return { points, sold };
}

/** One whole day's row out of a server's readings: `prices` some ten minutes apart, `edges` at the last blocks of its half hours with the counter of all traded so far. */
export function dayHalves(day: number, prices: readonly { t: number; p: number | null }[], edge: (end: number) => { p: number | null; v: number | null } | null): { p: (number | null)[]; v: number | null }[] {
  return Array.from({ length: 48 }, (_, i) => {
    const t0 = day + i * HALF;
    const own = prices.filter((x) => x.t >= t0 && x.t < t0 + HALF && x.p !== null);
    const [was, now] = [edge(t0), edge(t0 + HALF)];
    const mid = (j: number) => own.filter((x) => Math.floor((x.t - t0) / TENTH) === j).at(-1)?.p ?? null;
    return { p: [mid(0), mid(1), now?.p ?? mid(2)], v: was?.v != null && now?.v != null && now.v >= was.v ? now.v - was.v : null };
  });
}

/** A subnet's half hours in one: `file` up to where it ends, `days` from there on, and none from before it could be traded. */
export function joinHalves(file: Halves | null, days: Halves | null, first: number): Halved {
  const points: { t: number; p: number }[] = [];
  const sold = new Map<number, number>();
  let from = first;
  for (const row of [file, days]) {
    if (!row) continue;
    const got = unpackHalves(row);
    for (const x of got.points) if (x.t >= from) points.push(x);
    for (const [t, v] of got.sold) if (t >= from) sold.set(t, v);
    from = Math.max(from, (row.from + row.v.length / 2) * HALF);
  }
  return { points, sold };
}
export type Halved = { points: readonly { t: number; p: number }[]; /** What was traded in a half hour, in TAO, by when it began. */ sold: ReadonlyMap<number, number> };

/** What was traded in the half hours of a chart's own answer. */
export function soldOf(near: { s0?: number; s?: string }): ReadonlyMap<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; near.s && near.s0 && 2 * i < near.s.length; i++) {
    const x = unpackVol(near.s, i);
    if (x !== null) out.set((near.s0 + i) * HALF, x);
  }
  return out;
}

/** The row `soldOf` reads, from the half hour `s0` on: what was counted, and where nothing was, what the files have (`tail`, their last half hours, up to `end`). */
export function soldRow(s0: number, own: readonly (number | null)[], tail: string, end: number): string {
  const from = end / HALF - tail.length / 2;
  return own.map((v, i) => packVol(v ?? (s0 + i >= from ? unpackVol(tail, s0 + i - from) : null))).join("");
}

/**
 * Hourly candles with each hour's own trade in their bars, where both of its halves are known: the hourly counters are
 * read at blocks that fall some way past the hour (since the chain stood still on Dec 30, 2026), which put a bar under
 * the hour after it. The hour still running has its first half, or none yet. `unit`: what one TAO cost then.
 */
export function ownBars(row: readonly SubCandle[], sold: ReadonlyMap<number, number>, unit: (t: number) => number | null): SubCandle[] {
  return row.map((c, i) => {
    const [a, b, r] = [sold.get(c[0]), sold.get(c[0] + HALF), unit(c[0] + HALF)];
    const [o, h, l, k] = [c[1], c[2], c[3], c[4]];
    const bar = (v: number | null): SubCandle => [c[0], o, h, l, k, v === null ? null : Number(v.toPrecision(5))];
    if (r === null) return c;
    if (a !== undefined && b !== undefined) return bar((a + b) * r);
    return i === row.length - 1 && sold.has(c[0] - HALF) ? bar(a === undefined ? null : a * r) : c;
  });
}

/** The older candles up to `cut`, the newer ones from there on; where one side has none, or does not know what was traded, the other's. */
export function joinRows(old: readonly SubCandle[], now: readonly SubCandle[], cut: number): SubCandle[] {
  const out: SubCandle[] = [];
  for (let i = 0, j = 0; i < old.length || j < now.length; ) {
    const [o, w] = [old[i], now[j]];
    if (o && w && o[0] === w[0]) {
      out.push(o[0] < cut || (w[5] === null && o[5] !== null) ? o : w);
      i++;
      j++;
    } else if (!w || (o && o[0] < w[0])) out.push(old[i++]);
    else out.push(now[j++]);
  }
  return out;
}

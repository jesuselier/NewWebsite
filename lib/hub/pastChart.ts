// The Terminal's charts, all the way back (Dec 29, 2026; Jesus: "I should be able to move around the chart to different
// timelines, we should have up to the yearly or when hte subnet was created in data"; design-lab/landing/HUB-NOTES.md
// "Dec 29, 2026: the chart goes back to a subnet's first day"). Pure: the packed readings a browser fetches when it
// needs them (public/swarm/past, scripts/build-past-seed.mjs), the candles made of them, and the window a member drags
// and zooms over those candles.
import { DAY, foldCandles, HOUR, MINUTE, packPrice, packVol, startOf, unpackPrice, unpackVol, type Point, type SubCandle } from "./subnetCandles.ts";
import { joinBars, type Bar } from "./taoPrice.ts";

// ---------- packed readings

const A = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
/** Seconds since the time before, 3 characters each: up to three days. */
export function packTimes(ts: readonly number[]): { t0: number; t: string } {
  let last = Math.round((ts[0] ?? 0) / 1000);
  return {
    t0: last * 1000,
    t: ts
      .map((x) => {
        const n = Math.min(64 ** 3 - 1, Math.max(0, Math.round(x / 1000) - last));
        last += n;
        return A[n >> 12] + A[(n >> 6) & 63] + A[n & 63];
      })
      .join(""),
  };
}
export function unpackTimes(t0: number, s: string): number[] {
  let at = t0;
  return Array.from({ length: s.length / 3 }, (_, i) => (at += 1000 * ((A.indexOf(s[3 * i]) << 12) | (A.indexOf(s[3 * i + 1]) << 6) | A.indexOf(s[3 * i + 2]))));
}
/** Dollars go in by the hundred: the price scale ends at 100. */
export const packUsd = (v: number | null): string => packPrice(v === null ? null : v / 100);
const unpackUsd = (s: string, i: number): number | null => {
  const v = unpackPrice(s, i);
  return v === null ? null : v * 100;
};

/** When every reading was taken and what one TAO cost then: one file for all subnets. */
export type PastTimes = { t0: number; t: string; r: string };
/** One subnet's: its first reading's place in those times, then price and what was traded since the reading before. */
export type PastNet = { from: number; p: string; v: string };
/** Where a file is; `name`: times, tao, or a subnet's number. */
export const pastFile = (v: string, name: string): string => `/swarm/past/${v}/${name}.json`;
/** TAO's own: hourly, 4 hourly and daily candles, each its first start and 12 characters a candle ("" where there is none). */
export type PastTao = Record<"h" | "q" | "d", { t0: number; c: string }>;
export const TAO_STEPS = { h: HOUR, q: 4 * HOUR, d: DAY } as const;

/** What the server knows since those files were made, sent with the chart itself. */
export type Since = {
  /** The files' folder; null: this subnet has none (it is newer than they are), and `t` holds everything. */
  v: string | null;
  /** When it could first be traded (ms). */
  first: number;
  t0: number;
  t: string;
  p: string;
  v2: string;
  r: string;
};
/** A subnet's prices of the past day some ten minutes apart, for its half hours (fineCandles.ts). */
export type Near = Pick<Since, "t0" | "t" | "p" | "r">;
/** The same for TAO: hourly candles since. */
export type SinceTao = { v: string; first: number; bars: Bar[] };

export const packBars = (bars: readonly Bar[], step: number): { t0: number; c: string } => {
  const by = new Map(bars.map((b) => [b[0], b]));
  const [t0, end] = [bars[0]?.[0] ?? 0, bars.at(-1)?.[0] ?? -1];
  let c = "";
  for (let t = t0; t <= end; t += step) c += by.has(t) ? by.get(t)!.slice(1).map((x) => packUsd(x)).join("") : " ".repeat(12);
  return { t0, c };
};
export function unpackBars({ t0, c }: { t0: number; c: string }, step: number): Bar[] {
  return Array.from({ length: c.length / 12 }, (_, i): Bar | null => {
    const [o, h, l, k] = [0, 1, 2, 3].map((j) => unpackUsd(c, 4 * i + j));
    return o === null || h === null || l === null || k === null ? null : [t0 + i * step, o, h, l, k];
  }).filter((b) => b !== null);
}

// ---------- one market, from its first day to now

/** Readings in TAO, and what one TAO cost at each. */
export type Past = { points: Point[]; rate: number[] };
/** What one TAO cost at every one of the files' readings. */
export const pastRates = (times: PastTimes): (readonly [t: number, usd: number])[] => unpackTimes(times.t0, times.t).flatMap((t, i) => {
  const usd = unpackUsd(times.r, i);
  return usd === null ? [] : [[t, usd] as const];
});
/** The files' readings and the server's after them, as one. */
export function joinPast(files: { times: PastTimes; net: PastNet } | null, since: Since): Past {
  const points: Point[] = [];
  const rate: number[] = [];
  let sum = 0;
  const put = (t: number, p: number | null, v: number | null, r: number | null) => {
    if (t < since.first || t <= (points.at(-1)?.[0] ?? 0)) return;
    sum += v ?? 0;
    if (p === null || r === null) return;
    points.push([t, p, v === null ? null : sum]);
    rate.push(r);
  };
  if (files) unpackTimes(files.times.t0, files.times.t).forEach((t, i) => i >= files.net.from && put(t, unpackPrice(files.net.p, i - files.net.from), unpackVol(files.net.v, i - files.net.from), unpackUsd(files.times.r, i)));
  unpackTimes(since.t0, since.t).forEach((t, i) => put(t, unpackPrice(since.p, i), unpackVol(since.v2, i), unpackUsd(since.r, i)));
  return { points, rate };
}

/** The server's side of it: the readings after `after`, no closer than `gap` apart, each with what was traded since the one before. */
export function packSince(points: readonly Point[], rateAt: (t: number) => number | null, after: number, gap: number): Omit<Since, "v" | "first"> {
  const keep: Point[] = [];
  let base: number | null = null;
  for (const x of points) {
    if (x[0] <= after) base = x[2] ?? base;
    else if (!keep.length || x[0] - keep[keep.length - 1][0] >= gap) keep.push(x);
  }
  return {
    ...packTimes(keep.map((x) => x[0])),
    p: keep.map((x) => packPrice(x[1])).join(""),
    v2: keep
      .map(([, , v]) => {
        if (v === null) return packVol(null);
        const rise = base === null || v < base ? null : v - base;
        base = v;
        return packVol(rise);
      })
      .join(""),
    r: keep.map((x) => packUsd(rateAt(x[0]))).join(""),
  };
}

export const packNear = (points: readonly Point[], rateAt: (t: number) => number | null): Near => ({ ...packTimes(points.map((x) => x[0])), p: points.map((x) => packPrice(x[1])).join(""), r: points.map((x) => packUsd(rateAt(x[0]))).join("") });
export const unpackNear = (near: Near): { t: number; p: number; usd: number }[] => unpackTimes(near.t0, near.t).flatMap((t, i) => {
  const [p, usd] = [unpackPrice(near.p, i), unpackUsd(near.r, i)];
  return p === null || usd === null ? [] : [{ t, p, usd }];
});

/**
 * Where a row of candles stops being whole, going back: from there on the chart has no such short candles. A hole with a
 * whole row before it is only a hole: the newest two hours alone are no chart (Dec 31, 2026).
 */
export function solid(c: readonly SubCandle[], step: number): readonly SubCandle[] {
  const LOOK = 12;
  // an hour or two the chain or the node said nothing is a gap in it; most of them missing is its end
  const whole = (i: number, j: number) => (c[i][0] - c[j][0]) / step <= (i - j) * 1.5 + 1;
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.max(0, i - LOOK);
    if (whole(i, j)) continue;
    // from where the whole stretch begins
    let k = i;
    while (k > j && c[k][0] - c[k - 1][0] < step * 1.5) k--;
    if (c.length - k >= LEAST) return c.slice(k);
    // a few candles after the hole: what is before it counts, from the newest candle there that ends a whole stretch
    let b = k - 1;
    while (b >= LOOK && k - b <= LOOK && !whole(b, b - LOOK)) b--;
    if (b < LOOK || k - b > LOOK) return c.slice(k);
    i = b;
  }
  return c;
}

/** Months back the readings are further apart: an older candle is drawn from two of its own and the price it opened at. */
const OLD_READS = 2;
/**
 * Until late September 2026 one price a day was kept, at any hour of it: a day's candle runs from one of them to the next
 * and stands at the day it is mostly in, so that days go back to the first one too (Jesus: "up to the yearly or when hte
 * subnet was created in data"). Both its prices are real; how far it went in between nobody kept, so it has no wicks.
 * `dense`: the first reading that came sooner than that.
 */
function daily(points: readonly Point[], rate: (k: number) => number): { days: SubCandle[]; dense: number } {
  const days: SubCandle[] = [];
  let k = 1;
  for (; k < points.length && points[k][0] - points[k - 1][0] > DAY / 2; k++) {
    const [[t0, o, v0], [t1, c, v1]] = [points[k - 1], points[k]];
    const t = startOf((t0 + t1) / 2, DAY);
    // a day nobody read is a gap
    if (t1 - t0 > 1.6 * DAY || days.at(-1)?.[0] === t) continue;
    days.push([t, o, Math.max(o, c), Math.min(o, c), c, v0 !== null && v1 !== null && v1 >= v0 ? (v1 - v0) * rate(k) : null]);
  }
  return { days, dense: k - 1 };
}
const s6 = (x: number) => Number(x.toPrecision(6));
/** Every candle of one length there is, oldest first; the newest one is still open. */
export function pastCandles({ points, rate }: Past, step: number, unit: "usd" | "tao"): readonly SubCandle[] {
  if (!points.length) return [];
  const last = points[points.length - 1][0];
  const usd = unit === "usd";
  const own = usd ? points.map(([t, p, v], k): Point => [t, p * rate[k], v]) : points;
  let i = 0;
  // asked for later and later times only
  const at = (t: number) => {
    while (i < points.length - 1 && points[i + 1][0] <= t) i++;
    return rate[i];
  };
  const { days, dense } = step === DAY ? daily(own, usd ? (k) => rate[k] : () => 1) : { days: [], dense: 0 };
  const row = withPast(days, foldCandles(own, step, points[dense][0], last, usd ? at : () => 1, OLD_READS));
  return solid(usd ? row.map((k) => k.map((v, j) => (v === null || j === 0 ? v : s6(v))) as SubCandle) : row, step);
}
/** TAO's own: each length from the shortest candles that make it up, going back as far as those do. */
export function taoPast(files: Record<"h" | "q" | "d", Bar[]>, since: readonly Bar[], step: number): readonly SubCandle[] {
  const parts = ([[files.d, DAY], [files.q, 4 * HOUR], [files.h, HOUR], [since, HOUR]] as const).filter(([b, s]) => b.length && s <= step && step % s === 0);
  const bars: Bar[] = [];
  parts.forEach(([b], i) => {
    // up to a candle of this length that the shorter ones begin with
    const next = parts[i + 1]?.[0][0]?.[0] ?? Infinity;
    const edge = next === Infinity ? Infinity : startOf(next - 1, step) + step;
    const from = bars.length ? bars[bars.length - 1][0] : -Infinity;
    for (const x of b) if (x[0] > from && x[0] < edge) bars.push(x);
  });
  return solid(joinBars(bars, step, 0), step);
}

/** The candles of the files, and the ones the server made for the range in their places: they are the same where both have one, and the server's are newer. */
export function withPast(past: readonly SubCandle[], now: readonly SubCandle[]): readonly SubCandle[] {
  const has = new Set(now.map((c) => c[0]));
  return [...past.filter((c) => !has.has(c[0])), ...now].sort((a, b) => a[0] - b[0]);
}

// ---------- the window over them

/** The part of the chart in sight: how many candles across, and the time at its right side (null: now, and it stays there). */
export type View = { n: number; end: number | null };
/** What there is to look at: the first candle's start, the newest one's end, and how long each is. */
export type Track = { first: number; end: number; step: number };
/** Fewer candles than this is not a chart. */
export const LEAST = 12;
/** How many candles wide a row is, the missing ones too. */
export const slotsOf = (c: readonly SubCandle[], step: number): number => (c.length ? Math.round((c[c.length - 1][0] - c[0][0]) / step) + 1 : 0);
export const trackOf = (c: readonly SubCandle[], step: number): Track => ({ first: c[0]?.[0] ?? 0, end: (c[c.length - 1]?.[0] ?? 0) + step, step });
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const across = (t: Track) => Math.round((t.end - t.first) / t.step);

/** The window's own left side and width; never wider than what there is, never beyond either end of it. */
export function windowOf(v: View, t: Track): { t0: number; n: number; live: boolean } {
  const n = clamp(v.n, 1, Math.max(LEAST, across(t)));
  const end = v.end === null ? t.end : clamp(v.end, Math.min(t.end, t.first + n * t.step), t.end);
  return { t0: end - n * t.step, n, live: v.end === null || end >= t.end };
}
/** Moved by so many candles, back in time when more than 0. At the newest candle it follows the price again. */
export function moved(v: View, by: number, t: Track): View {
  const w = windowOf(v, t);
  const end = clamp(w.t0 + (w.n - by) * t.step, Math.min(t.end, t.first + w.n * t.step), t.end);
  return { n: v.n, end: end >= t.end - t.step * 0.05 ? null : end };
}
/** The candles of each length: where they begin, and what they are called. */
export type Rung = Track & { key: string };
/**
 * Closer (`by` under 1) or wider, around the time at `x` (0 the left side, 1 the right). Past `most` candles it goes to
 * longer ones, and back to shorter ones where those are there for the whole window: `rungs`, shortest first.
 */
export function zoomed(v: View, by: number, x: number, key: string, rungs: readonly Rung[], most: number): { key: string; view: View } {
  let i = Math.max(0, rungs.findIndex((r) => r.key === key));
  const w = windowOf(v, rungs[i]);
  const step = rungs[i].step;
  const pin = w.t0 + x * w.n * step;
  let span = Math.max(LEAST * rungs[0].step, w.n * by * step);
  const widest = Math.max(...rungs.map((r) => r.end - r.first));
  span = Math.min(span, widest);
  if (by > 1) while (i < rungs.length - 1 && (span / rungs[i].step > most || across(rungs[i]) * rungs[i].step < span * 0.999) && across(rungs[i + 1]) >= LEAST) i++;
  const left = (s: number) => pin - x * s;
  // the way back needs room to spare, or the two lengths would take turns
  if (by < 1) while (i > 0 && span / rungs[i - 1].step <= most * 0.7 && (left(span) >= rungs[i - 1].first || (w.live && rungs[i - 1].end - span >= rungs[i - 1].first))) i--;
  const to = rungs[i];
  const n = clamp(span / to.step, LEAST, Math.max(LEAST, across(to)));
  const end = left(n * to.step) + n * to.step;
  const next: View = { n, end: end >= to.end - to.step * 0.05 || (w.live && x > 0.98) ? null : end };
  return { key: to.key, view: next.end === null ? next : { n, end: clamp(next.end!, Math.min(to.end, to.first + n * to.step), to.end) } };
}

// ---------- the dates under it

const offsets = new Map<number, number>();
/** How far New York's clock is from UTC on a day (ms). */
function newYork(t: number): number {
  const d = Math.floor(t / DAY);
  let o = offsets.get(d);
  if (o === undefined) {
    const noon = d * DAY + 12 * HOUR;
    const h = Number(new Date(noon).toLocaleString("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/New_York" }));
    offsets.set(d, (o = (h - 12) * HOUR));
  }
  return o;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/**
 * A date under every so many candles, at most `want` of them. They belong to their own times: dragged along, they move
 * with their candles. Hours and minutes are New York's, days of candles that long are UTC's, as the candles are.
 */
export function dateMarks(t0: number, n: number, step: number, want: number): { i: number; text: string }[] {
  const span = n * step;
  const local = (t: number) => (step >= DAY ? t : t + newYork(t));
  const month = (t: number) => {
    const d = new Date(local(t));
    return d.getUTCFullYear() * 12 + d.getUTCMonth();
  };
  const named = (t: number) => MONTHS[new Date(local(t)).getUTCMonth()];
  const dayOf = (t: number) => `${named(t)} ${new Date(local(t)).getUTCDate()}`;
  const hours = [1, 2, 3, 6, 12].map((k) => ({ every: k * HOUR, of: (t: number) => Math.floor(local(t) / (k * HOUR)), text: (t: number) => {
    const h = Math.floor((local(t) % DAY) / HOUR);
    return h < k && h < step / HOUR + 0.5 && h === 0 ? dayOf(t) : `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
  } }));
  const minutes = [5, 10, 15, 30].map((k) => ({ every: k * MINUTE, of: (t: number) => Math.floor(local(t) / (k * MINUTE)), text: (t: number) => {
    const m = Math.floor((local(t) % DAY) / MINUTE);
    return m < k ? dayOf(t) : `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "AM" : "PM"}`;
  } }));
  const days = [1, 2, 3, 7, 14].map((k) => ({ every: k * DAY, of: (t: number) => Math.floor(local(t) / (k * DAY)), text: dayOf }));
  const months = [1, 2, 3, 6, 12].map((k) => ({ every: k * 30.4 * DAY, of: (t: number) => Math.floor(month(t) / k), text: (t: number) => (month(t) % 12 < k && k < 12 ? `${named(t)} ${Math.floor(month(t) / 12)}` : k === 12 ? String(Math.floor(month(t) / 12)) : named(t)) }));
  const by = [...minutes, ...hours, ...days, ...months].find((m) => m.every >= step && span / m.every <= want) ?? months[months.length - 1];
  const out: { i: number; text: string }[] = [];
  const first = startOf(t0 + step * (1 - 1e-6), step);
  for (let t = first; t < t0 + span; t += step) {
    const i = (t - t0) / step;
    if (i + 0.5 > n * 0.965 || by.of(t) === by.of(t - step)) continue;
    const text = by.text(t);
    // half a label's room at either side: "Jan 2026" and "10:20 PM" are longer
    if (i + 0.5 >= n * (text.length > 7 ? 0.06 : 0.04)) out.push({ i, text });
  }
  return out;
}

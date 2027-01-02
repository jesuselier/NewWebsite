// Candlesticks for every subnet (Dec 26, 2026; Jesus: "make unique", "use actual candlesticks";
// design-lab/landing/HUB-NOTES.md "Dec 26, 2026: Subnet pages"). Pure: type-only imports.
//
// Source: the chain's own spot price of every subnet (SwapRuntimeApi.current_alpha_price_all) and its traded-TAO counter
// (SubtensorModule.SubnetVolume) at blocks a fixed distance apart, never a price made up between two readings:
//   every 50 blocks (10 minutes)  the last day or so
//   every 300 blocks (an hour)    the last 7 days
//   every 600 blocks (2 hours)    7 to 30 days back
//   every 900 blocks (3 hours)    30 to 90 days back
// A candle opens at the last reading before its start (the price at that moment), closes at the last reading in it, and
// its high and low are the highest and lowest readings. A quick spike between two readings is therefore not in it, and
// the page says so. A stretch without enough readings has no candle (a gap), and a subnet too young for a range has no
// chart for it (a message instead). In dollars, every reading is multiplied by TAO's price at that time first
// (Hyperliquid, hourly), so the high and low are of the dollar price, not of the TAO one.

/** One reading of one subnet: time (ms), price (TAO), and the TAO traded so far (the chain's counter; null: not read). */
export type Point = readonly [t: number, p: number, v: number | null];
/** One candle: its start (ms), open, high, low, close, and what was traded in it in the same unit (null: not known). */
export type SubCandle = [t: number, o: number, h: number, l: number, c: number, v: number | null];

export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
export const WEEK = 7 * DAY;
/** When the candle of `step` ms that `t` is in begins: counted in UTC, and a week from its Monday, as on any chart. */
export const startOf = (t: number, step: number): number => {
  const from = step === WEEK ? 4 * DAY : 0;
  return Math.floor((t - from) / step) * step + from;
};

export type RangeKey = "1d" | "7d" | "30d" | "90d";
/** The chart's ranges: how far back, what one candle covers, and the words for both. */
export const CANDLE_RANGES: readonly { key: RangeKey; label: string; short: string; span: number; step: number; each: string; words: string }[] = [
  { key: "1d", label: "24 hours", short: "24H", span: DAY, step: HOUR, each: "1 hour", words: "the last 24 hours" },
  { key: "7d", label: "7 days", short: "7D", span: 7 * DAY, step: 4 * HOUR, each: "4 hours", words: "the last 7 days" },
  { key: "30d", label: "30 days", short: "30D", span: 30 * DAY, step: 12 * HOUR, each: "12 hours", words: "the last 30 days" },
  { key: "90d", label: "90 days", short: "90D", span: 90 * DAY, step: DAY, each: "1 day", words: "the last 90 days" },
];
export const DEFAULT_RANGE: RangeKey = "30d";

/** A finished candle of more than an hour needs this many readings of its own (the one at its open is extra); an hour's, one. */
export const MIN_READS = 3;
/** Fewer candles than this is not a chart. */
export const MIN_CANDLES = 12;
/** A reading older than this before the start of a candle of `step` ms is not its opening price; for minutes, one from the candle before. */
export const candleReach = (step: number): number => (step < HOUR ? step : Math.max(2.5 * HOUR, step * 0.35));
/** The same for the start of a whole span: 2.5 hours for a day or a week, 4 for 30 days, 8 for 90. */
export const spanReach = (span: number): number => Math.min(8 * HOUR, Math.max(2.5 * HOUR, span / 175));

/** TAO's dollar price over time: hourly candles [start, open, close], oldest first. */
export type TaoRate = readonly (readonly [t: number, o: number, c: number])[];

/** TAO's dollar price at `t` (between an hour's open and close, by the clock), or null outside the hours known. */
export function taoAt(rate: TaoRate, t: number): number | null {
  let lo = 0;
  let hi = rate.length - 1;
  if (hi < 0 || t < rate[0][0]) return null;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (rate[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  const [t0, o, c] = rate[lo];
  const x = (t - t0) / HOUR;
  // the hour still running, and one missing hour after it
  if (x > 2) return null;
  return o + (c - o) * Math.min(1, x);
}

/** The points in dollars; a point at a time without a TAO price is left out. */
export function inUsd(points: readonly Point[], rate: TaoRate): Point[] {
  return points.flatMap(([t, p, v]): Point[] => {
    const r = taoAt(rate, t);
    return r === null ? [] : [[t, p * r, v]];
  });
}

/**
 * Candles of `step` ms (startOf) from the points, oldest first, for the time after `from`. `volUnit` gives the
 * value of one TAO traded at a time (1 for TAO, the dollar price for dollars). A candle still running needs one reading,
 * a finished one `least`.
 */
export function foldCandles(points: readonly Point[], step: number, from: number, now: number, volUnit: (t: number) => number | null = () => 1, least: number = MIN_READS): SubCandle[] {
  const out: SubCandle[] = [];
  const first = startOf(from, step);
  const reach = candleReach(step);
  let i = 0;
  while (i < points.length && points[i][0] < first) i++;
  for (let t = first; t <= now; t += step) {
    const start = i;
    while (i < points.length && points[i][0] < t + step) i++;
    const own = points.slice(start, i);
    const running = t + step > now;
    if (own.length < (running || step <= HOUR ? 1 : least)) continue;
    const before = start > 0 && t - points[start - 1][0] <= reach ? points[start - 1] : null;
    const open = before ? before[1] : own[0][1];
    let h = open;
    let l = open;
    for (const [, p] of own) {
      if (p > h) h = p;
      if (p < l) l = p;
    }
    const last = own[own.length - 1];
    // traded: the counter's rise from the reading at the open to the last one with a counter
    let v0: number | null = null;
    for (let k = start - 1; k >= 0 && v0 === null && t - points[k][0] <= reach; k--) v0 = points[k][2];
    // without one at the open, what was traded since the candle's own first; a single one says nothing (Dec 30, 2026: it said
    // 0), and in a minute or a half hour that would leave out too much
    const counted = own.filter((x) => x[2] !== null);
    if (v0 === null && step >= HOUR && counted.length > 1) v0 = counted[0][2];
    const v1 = counted.length ? counted[counted.length - 1][2] : null;
    const unit = volUnit(t + step / 2 < now ? t + step / 2 : last[0]);
    const v = v0 !== null && v1 !== null && v1 >= v0 && unit !== null ? (v1 - v0) * unit : null;
    out.push([t, open, h, l, last[1], v]);
  }
  return out;
}

/** How many closes before a chart's first candle go with it: what its averages start from (chartTools.ts). */
export const LEAD = 60;
/** Those closes, a step apart, oldest first; they stop where a reading is missing. */
export function closesBefore(points: readonly Point[], step: number, first: number): number[] {
  const out: number[] = [];
  let i = points.length - 1;
  for (let end = first; out.length < LEAD; end -= step) {
    while (i >= 0 && points[i][0] >= end) i--;
    if (i < 0 || end - points[i][0] > candleReach(step)) break;
    out.push(Number(points[i][1].toPrecision(6)));
  }
  return out.reverse();
}

/** The candles with the open one at the price now (a new one starts where the last ended); as they are when it is older. */
export function withLive(c: readonly SubCandle[] | null, step: number, at: number, price: number | null): readonly SubCandle[] | null {
  if (!c || !c.length || price === null) return c;
  const t = startOf(at, step);
  const last = c[c.length - 1];
  if (t < last[0]) return c;
  if (t === last[0]) return [...c.slice(0, -1), [t, last[1], Math.max(last[2], price), Math.min(last[3], price), price, last[5]]];
  return t - last[0] === step ? [...c, [t, last[4], Math.max(last[4], price), Math.min(last[4], price), price, null]] : c;
}

/**
 * Where a span starts: the reading closest to `now - span` (Dec 30, 2026: it was the last one before it, up to an hour older,
 * while the hub took the block closest to a day ago, and in a fast day the two said -12.4% and -13.5% of one subnet). One
 * after it only when it is that much nearer (an hour in a day, two and a half minutes in an hour); one before it within the reach.
 * A day or longer starts on the hour (Dec 31, 2026): two pages read a quarter of an hour apart each had their own day ago,
 * and in a fast one the heatmap said -12.7% and the Subnets page -12.3% of one subnet at one price.
 */
function openIndex(points: readonly Point[], span: number, now: number): number {
  const target = (span >= DAY ? Math.round(now / HOUR) * HOUR : now) - span;
  const next = points.findIndex((x) => x[0] > target);
  const i = (next < 0 ? points.length : next) - 1;
  const before = i >= 0 ? target - points[i][0] : Infinity;
  const after = next >= 0 ? points[next][0] - target : Infinity;
  const at = after < before && after <= span / 24 ? next : before <= spanReach(span) ? i : -1;
  return at >= 0 && points[at][1] > 0 ? at : -1;
}
/** The reading a span started at, or null. */
export function openPoint(points: readonly Point[], span: number, now: number): Point | null {
  const i = openIndex(points, span, now);
  return i < 0 ? null : points[i];
}
/** The price a span started at, or null. */
export const openAt = (points: readonly Point[], span: number, now: number): number | null => openPoint(points, span, now)?.[1] ?? null;

/** One subnet's span as a single candle, in fractions of its opening price: [high, low, close]; null without the open. */
export type SpanCandle = [h: number, l: number, c: number];
export function spanCandle(points: readonly Point[], span: number, now: number): SpanCandle | null {
  const i = openIndex(points, span, now);
  if (i < 0 || i === points.length - 1) return null;
  const o = points[i][1];
  let [h, l] = [o, o];
  for (const x of points.slice(i + 1)) {
    if (x[1] > h) h = x[1];
    if (x[1] < l) l = x[1];
  }
  return [h / o - 1, l / o - 1, points[points.length - 1][1] / o - 1];
}

/** Whether the candles make a chart for the range: enough of them, and most of the range covered. */
export function enough(candles: readonly SubCandle[], range: { span: number; step: number }): boolean {
  return candles.length >= MIN_CANDLES && candles.length >= (range.span / range.step) * 0.5;
}

// ---------- small charts: a card's candles as text, 4 characters a candle (open, high, low, close on 64 levels)

const A = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";

/** The candles' shape between their own lowest low and highest high; "" for fewer than 6. A gap keeps its place ("    "). */
export function packShape(candles: readonly SubCandle[], step: number, slots: number, now: number): string {
  if (candles.length < 6) return "";
  const hi = Math.max(...candles.map((c) => c[2]));
  const lo = Math.min(...candles.map((c) => c[3]));
  const k = hi > lo ? 63 / (hi - lo) : 0;
  const q = (x: number) => A[Math.round((x - lo) * k)];
  const by = new Map(candles.map((c) => [c[0], c]));
  const last = Math.floor(now / step) * step;
  let s = "";
  for (let i = slots - 1; i >= 0; i--) {
    const c = by.get(last - i * step);
    s += c ? q(c[1]) + q(c[2]) + q(c[3]) + q(c[4]) : "    ";
  }
  return s;
}

/**
 * A small chart starts where the percent beside it is counted from (openIndex), so its first candle is what was left of that
 * hour or day. Without it (Jan 2, 2027) a subnet up 4.5% in a week stood beside candles that fell from top to bottom.
 */
export function spanShape(points: readonly Point[], span: number, step: number, now: number): string {
  const own = points.slice(Math.max(0, openIndex(points, span, now)));
  return packShape(foldCandles(own, step, now - span, now), step, span / step + 1, now);
}
/** The screener's Last 7 days: a candle for every 12 hours, the open one last; "" for too few. */
export const weekShape = (points: readonly Point[], now: number): string => spanShape(points, 7 * DAY, 12 * HOUR, now);

/** The last 30 days, a candle for every day, the open one last; "" for too few. */
export const monthShape = (points: readonly Point[], now: number): string => spanShape(points, 30 * DAY, DAY, now);

/** The last 24 hours, a candle for every hour or every few `hours`, the open one last; "" for too few. */
export const dayShape = (points: readonly Point[], now: number, hours = 1): string => spanShape(points, DAY, hours * HOUR, now);

/** The packed candles again: levels 0 to 63, null for a gap. */
export function unpackShape(s: string): ([o: number, h: number, l: number, c: number] | null)[] {
  const out: ([number, number, number, number] | null)[] = [];
  for (let i = 0; i + 3 < s.length; i += 4) {
    const v = [A.indexOf(s[i]), A.indexOf(s[i + 1]), A.indexOf(s[i + 2]), A.indexOf(s[i + 3])] as [number, number, number, number];
    out.push(v.some((x) => x < 0) ? null : v);
  }
  return out;
}

// ---------- the committed readings (lib/hub/subnetCandleSeed.json, scripts/build-candle-seed.mjs)

/**
 * `t`: the readings' times (ms), oldest first, `b`: their blocks. Per subnet, `p` holds 3 characters a reading (its
 * price on a log scale, exact to 0.003%; "   ": none) and `v` 2 characters a reading (the TAO traded since the reading
 * before, on a log scale, exact to 0.3%; "  ": not known), `c` the counter itself at the last one, TAO. `reg`: each
 * subnet's registration, [block, time]; `open`: where its trading opened, for those it did in the last 91 days.
 */
export type CandleSeed = { head: number; t: number[]; b: number[]; p: Record<string, string>; v: Record<string, string>; c: Record<string, number>; reg: Record<string, [number, number]>; open: Record<string, [number, number]> };

const P_MIN = Math.log(1e-7);
const P_STEP = (Math.log(100) - P_MIN) / (64 ** 3 - 1);
const V_MIN = Math.log(1e-3);
const V_STEP = (Math.log(1e7) - V_MIN) / (64 ** 2 - 3);

export function packPrice(p: number | null): string {
  if (p === null || !(p > 0)) return "   ";
  const n = Math.min(64 ** 3 - 1, Math.max(0, Math.round((Math.log(p) - P_MIN) / P_STEP)));
  return A[n >> 12] + A[(n >> 6) & 63] + A[n & 63];
}
export function unpackPrice(s: string, i: number): number | null {
  const a = A.indexOf(s[3 * i]);
  if (a < 0 || s[3 * i] === undefined) return null;
  return Math.exp(P_MIN + P_STEP * ((a << 12) | (A.indexOf(s[3 * i + 1]) << 6) | A.indexOf(s[3 * i + 2])));
}
/** 0 is its own value: nothing traded. */
export function packVol(v: number | null): string {
  if (v === null || v < 0) return "  ";
  const n = v < 1e-3 ? 0 : 1 + Math.min(64 ** 2 - 3, Math.max(0, Math.round((Math.log(v) - V_MIN) / V_STEP)));
  return A[n >> 6] + A[n & 63];
}
export function unpackVol(s: string, i: number): number | null {
  const a = s[2 * i] === undefined ? -1 : A.indexOf(s[2 * i]);
  if (a < 0) return null;
  const n = (a << 6) | A.indexOf(s[2 * i + 1]);
  return n === 0 ? 0 : Math.exp(V_MIN + V_STEP * (n - 1));
}

/** Every reading since the seed, packed as the seed is: 3 characters a price and 2 a rise of the traded counter. */
export type Since = { t: number[]; p: Record<string, string>; v: Record<string, string> };

/** `since` without what a newer seed holds already: its first rise was counted from a reading that is gone, so that one is not known. */
export function sinceAfter(since: Since, end: number): Since {
  const i = since.t.filter((t) => t <= end).length;
  if (!i) return since;
  const cut = (of: Record<string, string>, make: (s: string) => string) => Object.fromEntries(Object.entries(of).map(([n, s]) => [n, make(s)]));
  return { t: since.t.slice(i), p: cut(since.p, (s) => s.slice(3 * i)), v: cut(since.v, (s) => (since.t.length > i ? packVol(null) + s.slice(2 * i + 2) : "")) };
}

/** A reading that was known fills a hole when none stands nearer: ten minutes apart over the last day, an hour before it. */
const HOLE = 6 * MINUTE;
const OLD_HOLE = 35 * MINUTE;
/**
 * `since` with the readings `was` knew and it lacks (Dec 31, 2026; Jesus: "1h time frame looks incomplete on vanta"). A
 * server that starts knows no hours and gets them back a few a minute, and what it had gathered by then took the place of
 * the whole row: every subnet's hours were two candles, for the ten minutes after each deploy. What was traded in the
 * hole goes to the readings in it, so the next one's rise is only what is left of it.
 */
export function withKnown(since: Since, was: Since, now: number): Since {
  const rows = since.t.map((t, k) => ({ t, k, old: false }));
  let j = 0;
  let last = -Infinity;
  for (const [k, t] of was.t.entries()) {
    while (j < since.t.length && since.t[j] <= t) j++;
    const room = t > now - DAY ? HOLE : OLD_HOLE;
    if (t - Math.max(last, since.t[j - 1] ?? -Infinity) < room || (since.t[j] ?? Infinity) - t < room) continue;
    rows.push({ t, k, old: true });
    last = t;
  }
  if (rows.length === since.t.length) return since;
  rows.sort((a, b) => a.t - b.t);
  const out: Since = { t: rows.map((r) => r.t), p: {}, v: {} };
  for (const n of new Set([...Object.keys(since.p), ...Object.keys(was.p)])) {
    let given = 0;
    out.p[n] = rows.map(({ k, old }) => ((old ? was : since).p[n] ?? "").slice(3 * k, 3 * k + 3).padEnd(3)).join("");
    out.v[n] = rows
      .map(({ k, old }) => {
        const rise = unpackVol((old ? was : since).v[n] ?? "", k);
        if (rise === null) return packVol(null);
        if (old) {
          given += rise;
          return packVol(rise);
        }
        const left = Math.max(0, rise - given);
        given = 0;
        return packVol(left);
      })
      .join("");
  }
  return out;
}

/** `since` with a few whole readings of every price put in where they belong; one at a time it has, or before `from`, is left out, and so is one from a day back with the hours' own beside it: that one moves with every page. */
export function withReadings(since: Since, extra: readonly { ts: number; prices: readonly (readonly [netuid: number, tao: number])[] | null }[], from: number): Since {
  return extra.reduce((s, { ts, prices }) => {
    if (!prices || ts <= from || s.t.includes(ts)) return s;
    if (since.t.length && since.t[since.t.length - 1] - ts > DAY / 2 && since.t.some((t) => Math.abs(t - ts) < HOUR)) return s;
    const i = s.t.filter((t) => t < ts).length;
    const now = new Map(prices);
    const out: Since = { t: [...s.t.slice(0, i), ts, ...s.t.slice(i)], p: {}, v: {} };
    for (const n of new Set([...Object.keys(s.p), ...[...now.keys()].map(String)])) {
      const p = s.p[n] ?? "   ".repeat(s.t.length);
      const v = s.v[n] ?? "  ".repeat(s.t.length);
      out.p[n] = p.slice(0, 3 * i) + packPrice(now.get(Number(n)) ?? null) + p.slice(3 * i);
      out.v[n] = v.slice(0, 2 * i) + packVol(null) + v.slice(2 * i);
    }
    return out;
  }, since);
}

/**
 * One subnet's points from the seed, the traded counter counted from the first reading. They start where its trading
 * opened (often days after it registered): until then its price is the one the chain starts every subnet at, and nobody
 * can buy or sell there, so a change counted from it is not a gain anyone could have had. None before trading opens.
 */
export function seedPoints(seed: CandleSeed, netuid: number, start: number | null = seed.open[netuid]?.[0] ?? null): Point[] {
  const p = seed.p[netuid];
  if (!p) return [];
  const v = seed.v[netuid] ?? "";
  const from = Math.max(seed.reg[netuid]?.[0] ?? 0, start ?? 0);
  const out: Point[] = [];
  let sum = 0;
  for (let i = 0; i < seed.t.length; i++) {
    const x = unpackPrice(p, i);
    const dv = unpackVol(v, i);
    sum += dv ?? 0;
    if (x !== null && seed.b[i] >= from) out.push([seed.t[i], x, dv === null ? null : sum]);
  }
  return out;
}

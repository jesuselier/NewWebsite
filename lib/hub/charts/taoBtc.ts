// TAO vs BTC (Dec 14, 2026): TAO priced in BTC from the two daily series the hub already caches (hub-hl-tao-1d-v1,
// hub-hl-btc-1d-v3) and the live mids (hub-live-mids-v1), no new request. The ratio of each completed UTC day (TAO
// close over BTC close, same day), its 200D average, the live ratio now; the five tiles (TAO/BTC with its sats and
// 24H chip, the ratio's change since the UTC close 7 and 30 days before today and since Dec 31, the ratio against its
// 200D average, the 30D correlation of daily log returns with its beta, and the 30D volatility of each); the chart (the
// daily ratio and its 200D average, the last point live), its table, How to read this and the svg's hidden summary.
// Before Hyperliquid's first TAO candle (Feb 19, 2024) the ratio is the committed seed's (lib/hub/taoEarly.ts: MEXC
// spot TAO/USDT over BTC/USDT, one exchange and one UTC day, from Mar 4, 2023; Jesus, Dec 15, 2026: "same for TAO
// BTC"), put in front by the server (taoBtcSeries' `early`); the 200D average and every stat run on the joined days.
// The ranges, their default, the averages' ranges, the source line and the key row are the TAO price panel's (Jesus,
// Dec 15, 2026: "tao price & tao vs btc should be the same"): 30D, 90D, 1Y and ALL, opening on 1Y, the 200D drawn on
// 90D, 1Y and ALL.
// Pure: data and a width in, plain values and a ChartModel out; run-time imports only from the hub's pure modules, by
// .ts path.
import { DAY_MS, RANGE_DAYS, TAO_DEFAULT_RANGE, TAO_RANGES, movingAverage, type TaoRange } from "../candles.ts";
import { num, sig, signedPct, usdPrice, utcTime } from "../format.ts";
import { AGE_NOTE_AFTER } from "../freshness.ts";
import { pairRatio, type PairNow } from "../live.ts";
import { axisNum, linear, timeTicks } from "../viz/scale.ts";
import { linePath, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";
import { AVG_NEW, AVG_RANGES, SOURCE_EARLY, priceTicks, utcDate } from "./taoPrice.ts";
import type { BtcDay } from "../fng";
import type { Candle } from "../types";

/** The TAO price panel's own ranges and default (lib/hub/candles.ts), so the two panels cannot drift apart. */
export type TaoBtcRange = TaoRange;
export const TAO_BTC_RANGES: readonly TaoBtcRange[] = TAO_RANGES;
export const TAO_BTC_DEFAULT: TaoBtcRange = TAO_DEFAULT_RANGE;
/** Days in each range, counted back from today (today, live, is day 1), as the TAO price panel counts. */
export const TAO_BTC_DAYS: Record<TaoBtcRange, number> = RANGE_DAYS;
/** What each range is called in the table's caption and the svg's summary (ALL with the seed's days: rangeSpan). */
const RANGE_SPAN: Record<TaoBtcRange, string> = { "30D": "the last 30 days", "90D": "the last 90 days", "1Y": "the past year", ALL: "since TAO listed on Hyperliquid" };

/** The key row's source line when every day in the range is Hyperliquid's (at most 5 words, as TAO DCA's). */
export const TAO_BTC_SOURCE = "Hyperliquid TAO and BTC perps";

/** The key row's source line for a range's points: "MEXC spot, then Hyperliquid perp" (TAO DCA's and TAO price's words)
 * when the range starts on the seed's days, else Hyperliquid's. */
export function taoBtcSource(points: RatioDay[]): string {
  return points.length && points[0].early ? SOURCE_EARLY : TAO_BTC_SOURCE;
}

/** The ranges that draw the 200D average (its line, key, crosshair row and table column): TAO price's (90D, 1Y and ALL;
 * on 30D a 200 day line can sit far off a month of days and squash them). The vs 200D avg tile shows on every range. */
export function avgDrawn(range: TaoBtcRange): boolean {
  return AVG_RANGES.includes(range);
}

/** A range's span words for its points: ALL from the seed's first day is "since Mar 4, 2023", not Hyperliquid's listing. */
function rangeSpan(points: RatioDay[], range: TaoBtcRange): string {
  return range === "ALL" && points.length && points[0].early ? `since ${utcDate(points[0].day * DAY_MS)}` : RANGE_SPAN[range];
}

/** The window of the tiles' correlation, beta and volatility, and the longer ones in How to read this. */
export const RETURN_WINDOWS = [30, 90, 365] as const;
/** Days in a year, for annualising a daily volatility (crypto trades every day). */
export const YEAR_DAYS = 365;
/** The average line's length, in daily ratios. */
export const AVG_DAYS = 200;

/** The legend keys (2 words at most). */
export const TAO_BTC_KEYS = { ratio: "TAO/BTC", avg: "200D avg" } as const;

/**
 * Completed UTC days with both closes, as the browser gets them: the first day's number (whole days since Jan 1,
 * 1970), then per day from it the TAO and the BTC close (both null for a day either series lacks). `h0`, only when the
 * seed's days were put in front: Hyperliquid's first TAO day; the days before it are the seed's (MEXC spot).
 */
export type TaoBtcSeries = { d0: number; tao: (number | null)[]; btc: (number | null)[]; h0?: number };

/** Daily TAO and BTC closes from before Hyperliquid listed TAO, one a UTC day from d0, both from one exchange
 * (lib/hub/taoEarly.ts: MEXC spot TAO/USDT and BTC/USDT, USDT as $1). */
export type EarlyPair = { d0: number; tao: readonly number[]; btc: readonly number[] };

const okClose = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/**
 * The two cached daily series -> the days both have, completed only: a day counts once it had ended when each series
 * was read (TAO's candles every 5 minutes, BTC's closes hourly), so a close is never the price at a read. BTC days are
 * traded days (fng.ts btcDays). With `early`, every day before Hyperliquid's first TAO candle that the seed has comes
 * first, with the seed's own TAO and BTC closes (one exchange, one day, never Hyperliquid's BTC beside MEXC's TAO);
 * from that first candle on, Hyperliquid's only (it wins on any overlap; each day once). null when no day is shared.
 */
export function taoBtcSeries(candles: Candle[], taoAsOf: number, btc: BtcDay[], btcAsOf: number, early?: EarlyPair): TaoBtcSeries | null {
  const btcBy = new Map<number, number>();
  for (const [d, c] of btc) if ((d + 1) * DAY_MS <= btcAsOf && c > 0 && Number.isFinite(c)) btcBy.set(d, c);
  const rows: [number, number, number][] = [];
  let h0 = Infinity;
  for (const k of candles) {
    if (k[0] % DAY_MS !== 0) continue;
    h0 = Math.min(h0, k[0] / DAY_MS);
    if (k[0] + DAY_MS > taoAsOf || !(k[4] > 0)) continue;
    const d = k[0] / DAY_MS;
    const b = btcBy.get(d);
    if (b !== undefined) rows.push([d, k[4], b]);
  }
  if (!rows.length) return null;
  const pre: [number, number, number][] = [];
  if (early && Number.isInteger(early.d0)) {
    for (let i = 0; i < early.tao.length && early.d0 + i < h0; i++) {
      const t = early.tao[i];
      const b = early.btc[i];
      if (okClose(t) && okClose(b)) pre.push([early.d0 + i, t, b]);
    }
  }
  const all = pre.length ? [...pre, ...rows] : rows;
  const d0 = all[0][0];
  const len = all[all.length - 1][0] - d0 + 1;
  const tao: (number | null)[] = new Array(len).fill(null);
  const bt: (number | null)[] = new Array(len).fill(null);
  for (const [d, t, b] of all) {
    tao[d - d0] = t;
    bt[d - d0] = b;
  }
  return pre.length ? { d0, tao, btc: bt, h0 } : { d0, tao, btc: bt };
}

/**
 * The series as the page sends it (Dec 20, 2026): without TAO's closes when the TAO price view's own day rows give each
 * one back (taoBtcFromDays), so TAO's daily closes travel once; else the series as it is (`tao` with it).
 */
export type TaoBtcWire = { d0: number; btc: (number | null)[]; h0?: number; tao?: (number | null)[] };

/**
 * The series back from the page's data: TAO's close on each day with a BTC close is the TAO price view's row that opens
 * at that day's UTC midnight (`days`: [days after t0, o, h, l, c, v], oldest first, as the server made them; never the
 * live rows, so today's open candle stays out, as taoBtcSeries leaves it).
 */
export function taoBtcFromDays(w: TaoBtcWire, t0: number, days: readonly (readonly number[])[]): TaoBtcSeries {
  if (w.tao) return w as TaoBtcSeries;
  const close = new Map<number, number>();
  if (t0 % DAY_MS === 0) for (const r of days) if (Number.isInteger(r[0])) close.set(t0 / DAY_MS + r[0], r[4]);
  const tao = w.btc.map((b, i) => (b === null ? null : (close.get(w.d0 + i) ?? null)));
  return w.h0 === undefined ? { d0: w.d0, tao, btc: w.btc } : { d0: w.d0, tao, btc: w.btc, h0: w.h0 };
}

/** The series for the page: TAO's closes left out when taoBtcFromDays gives every one back exactly, else whole. */
export function taoBtcWire(s: TaoBtcSeries, t0: number, days: readonly (readonly number[])[]): TaoBtcWire {
  const { tao, ...rest } = s;
  const back = taoBtcFromDays(rest, t0, days).tao;
  return back.length === tao.length && back.every((x, i) => Object.is(x, tao[i])) ? rest : s;
}

/** One day of the ratio: its UTC day number, the two closes (or the live mids), TAO in BTC, and the 200D average of
 * the ratio at that day (null before 200 days; today's live point takes yesterday's). `early`: a seed day before
 * Hyperliquid listed TAO (MEXC spot closes). */
export type RatioDay = { day: number; tao: number; btc: number; r: number; avg: number | null; live?: boolean; early?: true };

/** The series' days that have both closes, oldest first, each with its ratio and the ratio's 200D average (the mean of
 * the last 200 daily ratios, by reading: a missing day is skipped, never filled in), over the joined days: the
 * average on Hyperliquid's first 199 days still takes the seed's ratios before them. */
export function ratioDays(s: TaoBtcSeries): RatioDay[] {
  const out: RatioDay[] = [];
  for (let i = 0; i < s.tao.length; i++) {
    const t = s.tao[i];
    const b = s.btc[i];
    if (t === null || b === null || !(t > 0) || !(b > 0)) continue;
    const day = s.d0 + i;
    out.push(s.h0 !== undefined && day < s.h0 ? { day, tao: t, btc: b, r: t / b, avg: null, early: true } : { day, tao: t, btc: b, r: t / b, avg: null });
  }
  const avg = movingAverage(
    out.map((d) => d.r),
    AVG_DAYS,
  );
  out.forEach((d, i) => (d.avg = avg[i]));
  return out;
}

/** The UTC day number of a time in ms. */
const dayOf = (ms: number) => Math.floor(ms / DAY_MS);

/** Correlation, beta and both volatilities over one window of daily log returns. */
export type ReturnStats = { n: number; from: number; to: number; corr: number; beta: number; volTao: number; volBtc: number };

/**
 * The last `n` daily log returns both series have, ln(close / previous day's close) for each, over consecutive UTC
 * days only (a return never spans a missing day), oldest first; null with fewer than n.
 */
export function dailyReturns(days: RatioDay[], n: number): { tao: number[]; btc: number[]; from: number; to: number } | null {
  const tao: number[] = [];
  const btc: number[] = [];
  let to = 0;
  let from = 0;
  for (let i = days.length - 1; i > 0 && tao.length < n; i--) {
    const a = days[i - 1];
    const b = days[i];
    if (b.day - a.day !== 1) continue;
    if (!tao.length) to = b.day;
    from = b.day;
    tao.push(Math.log(b.tao / a.tao));
    btc.push(Math.log(b.btc / a.btc));
  }
  if (tao.length < n) return null;
  return { tao: tao.reverse(), btc: btc.reverse(), from, to };
}

/**
 * Pearson correlation of the two series' daily log returns over the window, beta = cov(TAO, BTC) / var(BTC), and each
 * one's volatility: the sample standard deviation (n - 1) of its returns times the square root of 365. null with fewer
 * returns than the window, or no movement.
 */
export function returnStats(days: RatioDay[], n: number): ReturnStats | null {
  const r = dailyReturns(days, n);
  if (!r || n < 2) return null;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const mt = mean(r.tao);
  const mb = mean(r.btc);
  let ct = 0;
  let cb = 0;
  let cov = 0;
  for (let i = 0; i < n; i++) {
    const a = r.tao[i] - mt;
    const b = r.btc[i] - mb;
    ct += a * a;
    cb += b * b;
    cov += a * b;
  }
  if (!(ct > 0) || !(cb > 0)) return null;
  const varT = ct / (n - 1);
  const varB = cb / (n - 1);
  const c = cov / (n - 1);
  return { n, from: r.from, to: r.to, corr: c / Math.sqrt(varT * varB), beta: c / varB, volTao: Math.sqrt(varT * YEAR_DAYS), volBtc: Math.sqrt(varB * YEAR_DAYS) };
}

/** A change anchor: the window's key, the completed day it is measured from (its ratio), and the change. */
export type RatioChange = { key: "7D" | "30D" | "YTD"; day: number; from: RatioDay | null; change: number | null };

export type TaoBtcStats = {
  /** Today's UTC day: the now point's day, else the day after the last completed one. */
  today: number;
  /** The ratio now, its 24H change and the pair it came from; null without a price now. */
  now: { r: number; ch24: number | null; pair: PairNow } | null;
  changes: RatioChange[];
  /** The latest 200D average (of completed days) and the ratio now against it. */
  avg: number | null;
  vsAvg: number | null;
  /** Correlation, beta and volatility over 30, 90 and 365 days of returns (null when the series is shorter). */
  windows: Record<(typeof RETURN_WINDOWS)[number], ReturnStats | null>;
  /** The highest and lowest daily ratio over every completed day. */
  high: RatioDay | null;
  low: RatioDay | null;
};

/**
 * Every tile's and How line's number. The changes are the ratio now against the ratio of a completed UTC day: 7 and
 * 30 days before today, and Dec 31 of last year (YTD); a missing anchor day reads n/a, never another day's.
 */
export function taoBtcStats(days: RatioDay[], pair: PairNow | null): TaoBtcStats {
  const last = days.length ? days[days.length - 1] : null;
  const now = pair && pair.tao > 0 && pair.btc > 0 ? { ...pairRatio(pair), pair } : null;
  const today = pair ? dayOf(pair.at) : last ? last.day + 1 : 0;
  const by = new Map(days.map((d) => [d.day, d]));
  const year = new Date(today * DAY_MS).getUTCFullYear();
  const anchors: [RatioChange["key"], number][] = [
    ["7D", today - 7],
    ["30D", today - 30],
    ["YTD", Date.UTC(year - 1, 11, 31) / DAY_MS],
  ];
  const changes = anchors.map(([key, day]): RatioChange => {
    const from = by.get(day) ?? null;
    return { key, day, from, change: now && from ? now.r / from.r - 1 : null };
  });
  const avg = last ? last.avg : null;
  let high: RatioDay | null = null;
  let low: RatioDay | null = null;
  for (const d of days) {
    if (!high || d.r > high.r) high = d;
    if (!low || d.r < low.r) low = d;
  }
  return {
    today,
    now,
    changes,
    avg,
    vsAvg: now && avg !== null && avg > 0 ? now.r / avg - 1 : null,
    windows: { 30: returnStats(days, 30), 90: returnStats(days, 90), 365: returnStats(days, 365) },
    high,
    low,
  };
}

/** TAO in BTC: 4 significant digits on a tile ("0.003326"), 5 in a line or a table ("0.0033260"). */
export function ratioText(r: number | null | undefined, digits = 5): string {
  return sig(r, digits);
}

/** TAO in satoshis ("332,599 sats"). */
export function satsText(r: number): string {
  return `${num(r * 1e8)} sats`;
}

/** A correlation or a beta, two decimals ("0.78"). */
export function coef(x: number | null | undefined): string {
  return num(x, 2);
}

/** A volatility, from a fraction, no decimals ("104%"). */
export function volText(x: number | null | undefined): string {
  return x === null || x === undefined || !Number.isFinite(x) ? "n/a" : `${num(x * 100)}%`;
}

/**
 * The chart's points for a range: the completed days from today - (N - 1) on, then today's point at the price now
 * (live, with yesterday's 200D average) when it is newer than the last completed day. A price read before the last
 * completed day ended (the marks read just before 00:00 UTC, the candles just after) keeps that day's close and adds no
 * point: a close is never dropped for an older price, and a day never shows twice (Dec 14, 2026 B2 review).
 */
export function rangePoints(days: RatioDay[], s: TaoBtcStats, range: TaoBtcRange): RatioDay[] {
  const n = TAO_BTC_DAYS[range];
  const from = Number.isFinite(n) ? s.today - (n - 1) : -Infinity;
  const out = days.filter((d) => d.day >= from);
  const last = days.length ? days[days.length - 1] : null;
  if (s.now && (!last || s.today > last.day)) out.push({ day: s.today, tao: s.now.pair.tao, btc: s.now.pair.btc, r: s.now.r, avg: s.avg, live: true });
  return out;
}

/** The svg's hidden summary (its desc, never shown): one sentence from the range's own numbers, the 200D average only
 * on the ranges that draw it (avgDrawn: not on 30D, review fixes, Dec 15, 2026). */
export function taoBtcAnswer(points: RatioDay[], s: TaoBtcStats, range: TaoBtcRange): string {
  if (!points.length) return "No TAO/BTC days in this range.";
  const a = points[0];
  const b = points[points.length - 1];
  const ch = b.r / a.r - 1;
  const dir = ch >= 0 ? "up" : "down";
  const avg = s.avg !== null && avgDrawn(range) ? `; 200D average ${ratioText(s.avg)}` : "";
  const src = a.early ? " (MEXC spot)" : "";
  return `TAO/BTC ${rangeSpan(points, range)}: ${ratioText(b.r)} on ${utcDate(b.day * DAY_MS)}, ${dir} ${signedPct(Math.abs(ch), 1).replace(/^\+/, "")} from ${ratioText(a.r)} on ${utcDate(a.day * DAY_MS)}${src}${avg}.`;
}

/** The table view: one row a day, newest first (day, TAO close, BTC close, ratio, and the 200D average on the ranges
 * that draw it); today's at the mids. */
export function taoBtcTable(points: RatioDay[], range: TaoBtcRange): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  const avg = avgDrawn(range);
  const young = avg && points.some((p) => p.avg === null);
  // the range's seed days: MEXC spot closes to the last of them, Hyperliquid's from its first day after
  const split = sourceSplit(points);
  const early = split ? `; MEXC spot closes to ${utcDate(split.mexcTo * DAY_MS)}${split.hlFrom !== null ? `, Hyperliquid's from ${utcDate(split.hlFrom * DAY_MS)}` : ""}` : "";
  return {
    caption: `TAO and BTC daily closes in US dollars, ${avg ? "TAO in BTC and its 200 day average" : "and TAO in BTC"}, ${rangeSpan(points, range)}, newest first; today at the live mids${young ? `; ${AVG_NEW} before 200 days of ratios` : ""}${early}`,
    columns: [
      { label: "Day (UTC)" },
      { label: "TAO", numeric: true },
      { label: "BTC", numeric: true },
      { label: "TAO/BTC", numeric: true },
      ...(avg ? [{ label: TAO_BTC_KEYS.avg, numeric: true }] : []),
    ],
    rows: points
      .map((p) => [
        `${utcDate(p.day * DAY_MS)}${p.live ? ", live" : ""}`,
        usdPrice(p.tao),
        usdPrice(p.btc),
        ratioText(p.r),
        ...(avg ? [p.avg === null ? AVG_NEW : ratioText(p.avg)] : []),
      ])
      .reverse(),
  };
}

/**
 * The panel's age note (PanelShell): it follows the read that turns clearly old first, each at its own source's age
 * (freshness.ts AGE_NOTE_AFTER: TAO's 5 minute candles after 30 minutes, the hourly BTC closes after 3 hours, as the
 * Bitcoin sentiment panel), and says that read's own time. While the BTC refresh keeps failing the ratio history, its
 * 200D average, correlation and volatility stop at BTC's last day, so the note must not follow TAO alone (Dec 14, 2026
 * B2 review).
 */
export function taoBtcAge(taoAsOf: number, btcAsOf: number): { source: "tao" | "sentiment"; asOf: number } {
  return btcAsOf + AGE_NOTE_AFTER.sentiment < taoAsOf + AGE_NOTE_AFTER.tao ? { source: "sentiment", asOf: btcAsOf } : { source: "tao", asOf: taoAsOf };
}

/** Where the days' closes switch from the seed to Hyperliquid: the last seed day and the first Hyperliquid day (null
 * when every day is the seed's); null without a seed day. */
function sourceSplit(days: RatioDay[]): { mexcTo: number; hlFrom: number | null } | null {
  let mexcTo: number | null = null;
  let hlFrom: number | null = null;
  for (const d of days) {
    if (d.early) mexcTo = d.day;
    else if (hlFrom === null) hlFrom = d.day;
  }
  return mexcTo === null ? null : { mexcTo, hlFrom };
}

/** How's price lines: Hyperliquid's perps, and before its first TAO day the seed's MEXC spot closes, each with its span. */
function prices(days: RatioDay[]): { term: string; text: string }[] {
  const split = sourceSplit(days);
  const hl = { term: "Prices", text: "Hyperliquid's TAO and BTC perpetuals, UTC daily closes" };
  if (!split) return [hl];
  return [
    split.hlFrom !== null ? { term: "Hyperliquid", text: `TAO and BTC perps, UTC daily closes from ${utcDate(split.hlFrom * DAY_MS)}` } : hl,
    { term: "MEXC spot", text: `TAO/USDT and BTC/USDT daily closes to ${utcDate(split.mexcTo * DAY_MS)}` },
  ];
}

/** How to read this: short labels and numbers. */
export function taoBtcHow(days: RatioDay[], s: TaoBtcStats): { term: string; text: string }[] {
  const w = s.windows;
  const per = (f: (x: ReturnStats) => string, sep = ", ") =>
    RETURN_WINDOWS.map((n) => `${n === 365 ? "1Y" : `${n}D`} ${w[n] ? f(w[n] as ReturnStats) : "n/a"}`).join(sep);
  const w30 = w[30];
  return [
    { term: "Ratio", text: "TAO close over BTC close, same UTC day; today from the live mids" },
    ...(s.now ? [{ term: "Now", text: `${ratioText(s.now.r)}, ${utcTime(s.now.pair.at)}` }] : []),
    ...s.changes.map((c) => ({ term: `${c.key} vs`, text: c.from ? `${utcDate(c.day * DAY_MS)} close, ${ratioText(c.from.r)}` : `${utcDate(c.day * DAY_MS)}, no close` })),
    ...(s.avg !== null ? [{ term: TAO_BTC_KEYS.avg, text: `${ratioText(s.avg)}, mean of the last ${AVG_DAYS} completed days` }] : []),
    { term: "Correlation", text: per((x) => coef(x.corr)) },
    { term: "Beta", text: per((x) => coef(x.beta)) },
    { term: "Volatility", text: per((x) => `TAO ${volText(x.volTao)}, BTC ${volText(x.volBtc)}`, "; ") },
    ...(w30 ? [{ term: "30D returns", text: `${utcDate(w30.from * DAY_MS)} to ${utcDate(w30.to * DAY_MS)}, completed UTC days` }] : []),
    { term: "Method", text: "daily log returns; volatility is their sample SD times the square root of 365" },
    ...(s.high ? [{ term: "High", text: `${ratioText(s.high.r)}, ${utcDate(s.high.day * DAY_MS)}${s.high.early ? ", MEXC" : ""}` }] : []),
    ...(s.low ? [{ term: "Low", text: `${ratioText(s.low.r)}, ${utcDate(s.low.day * DAY_MS)}${s.low.early ? ", MEXC" : ""}` }] : []),
    ...(days.length ? [{ term: "Days", text: `${num(days.length)} since ${utcDate(days[0].day * DAY_MS)}` }] : []),
    ...prices(days),
  ];
}

/** Below this plot width the chart is the phone variant (shorter), as the TAO price's. */
export const TAO_BTC_PHONE_W = 600;

/**
 * The chart at a width (320 px tall, 240 under a 600 px plot): a right axis of round ratios (BTC), date ticks under the
 * plot, the 200D average as a 1 px reference line (--viz-ref, TAO price's own .tao-a200) when `avg` (avgDrawn: 90D, 1Y
 * and ALL), the ratio as a 1.5 px cream line with an end dot (the last point live). Solid lines that differ by colour
 * and weight, never dashes. One crosshair hit a day: the ratio, its sats, the two prices and the 200D average.
 */
export function layoutTaoBtc(points: RatioDay[], width: number, avgLine = true): ChartModel {
  const W = Math.max(240, Math.round(width));
  const H = W < TAO_BTC_PHONE_W ? 240 : 320;
  const n = points.length;
  if (!n) return emptyModel(W, H, "No days");
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    for (const v of [p.r, avgLine ? p.avg : null]) {
      if (v === null || !Number.isFinite(v)) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  const span = hi - lo || hi * 0.02;
  const y0 = lo - span * 0.06;
  const y1 = hi + span * 0.06;
  const m0 = { t: 10, b: 26 };
  const PH = H - m0.t - m0.b;
  // round ratios inside the padded range, at least 3 labelled (as the TAO price axis)
  const yy = linear(y0, y1, m0.t + PH, m0.t);
  const yt = priceTicks(y0, y1, W < TAO_BTC_PHONE_W ? 4 : 5, (v) => yy(v) >= m0.t - 1 && yy(v) <= m0.t + PH - 6);
  const labels = yt.ticks.map((v) => axisNum(v, yt.step));
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 6, r: Math.ceil(labelW) + 18, t: m0.t, b: m0.b };
  const d0 = points[0].day;
  const d1 = points[n - 1].day;
  const X = linear(d0, d1 === d0 ? d0 + 1 : d1, m.l + 4, W - m.r - 8);
  const Y = yy;
  const nodes: SvgNode[] = [];
  yt.ticks.forEach((v, k) => {
    const gy = r1(Y(v));
    if (gy < m.t - 1 || gy > H - m.b + 1) return;
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: "viz-grid" });
    nodes.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: labels[k], c: "t-tick" });
  });
  // date ticks, each kept inside the plot and 8 px from the one before
  const tt = timeTicks(d0 * DAY_MS, d1 * DAY_MS, W < TAO_BTC_PHONE_W ? 3 : 7);
  let lastRight = -Infinity;
  for (const tk of tt) {
    const half = textWidth(tk.label, 11) / 2;
    const tx = Math.max(m.l + half, Math.min(W - m.r - half, X(tk.t / DAY_MS)));
    if (tx - half < lastRight + 8) continue;
    lastRight = tx + half;
    nodes.push({ t: "text", x: r1(tx), y: H - 7, s: tk.label, c: "t-tick", a: "middle" });
  }
  const avg = avgLine ? linePath(points.map((p) => (p.avg === null ? null : [X(p.day), Y(p.avg)]))) : null;
  if (avg) nodes.push({ t: "path", d: avg, c: "tao-a200" });
  nodes.push({ t: "path", d: linePath(points.map((p) => [X(p.day), Y(p.r)])), c: "viz-price", k: "ratio" });
  const end = points[n - 1];
  nodes.push({ t: "circle", cx: r1(X(end.day)), cy: r1(Y(end.r)), r: 4, c: "m-price ring2", k: "ratio" });
  const xs = points.map((p) => X(p.day));
  const hits: Hit[] = points.map((p, i) => {
    const left = i > 0 ? (xs[i - 1] + xs[i]) / 2 : m.l;
    const right = i < n - 1 ? (xs[i] + xs[i + 1]) / 2 : W - m.r;
    const prev = i > 0 && points[i - 1].day === p.day - 1 ? points[i - 1] : null;
    return {
      key: `d${i}`,
      x: r1(left),
      y: m.t,
      w: r1(Math.max(1, right - left)),
      h: H - m.b - m.t,
      cx: r1(xs[i]),
      cy: r1(Y(p.r)),
      dots: [{ x: r1(xs[i]), y: r1(Y(p.r)) }],
      tip: {
        value: ratioText(p.r),
        name: `${utcDate(p.day * DAY_MS)}, ${p.live ? "now (live mids)" : p.early ? "MEXC close (UTC day)" : "close (UTC day)"}`,
        rows: [
          { a: satsText(p.r) },
          ...(prev ? [{ a: signedPct(p.r / prev.r - 1, 2), b: "vs previous day" }] : []),
          { a: usdPrice(p.tao), b: "TAO" },
          { a: usdPrice(p.btc), b: "BTC" },
          ...(avgLine && p.avg !== null ? [{ key: "ref" as const, a: ratioText(p.avg), b: TAO_BTC_KEYS.avg }] : []),
        ],
      },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}

/**
 * The panel's Unavailable line, naming the read that failed (final review fixes, Dec 15, 2026: "Hyperliquid did not
 * answer" sat over a TAO perp panel showing Hyperliquid's marks): TAO's daily candles, BTC's, or both.
 */
export function taoBtcDown(taoOk: boolean, btcOk: boolean): string {
  const which = !taoOk && !btcOk ? "TAO and BTC" : !taoOk ? "TAO" : !btcOk ? "BTC" : "daily";
  return `Unavailable. Hyperliquid's ${which} candles did not answer, so no TAO/BTC ratio is shown.`;
}

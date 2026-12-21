// ETH/BTC (Dec 15, 2026): the Trending panel's third view, ETH priced in BTC from Hyperliquid's ETH daily closes
// (hub-hl-eth-1d-v1, lib/hub/sources-sentiment.ts, hourly) over the BTC daily closes the panel already reads
// (hub-hl-btc-1d-v3), and the live mids (hub-live-mids-v1) for today. Five tiles (the ratio now with its 24H change
// and ETH's USD price; its change since the close 30 and 365 days before today; the ratio against its 200D
// average; how far below its highest daily ratio of the past year it is; ETH's 30D volatility with BTC's), the chart
// (the daily ratio and its 200D average, 3M, 1Y and ALL, the last point live), its table,
// How to read this and the svg's hidden summary. The same rules as TAO vs BTC (charts/taoBtc.ts): completed UTC days
// only, a ratio of two closes of the same day and venue, a missing anchor day reads n/a, never another day's.
// Pure: data and a width in, plain values and a ChartModel out; run-time imports only from the hub's pure modules, by
// .ts path.
import { DAY_MS, movingAverage } from "../candles.ts";
import { num, sig, signedPct, usdPrice, utcTime } from "../format.ts";
import { axisNum, linear, timeTicks } from "../viz/scale.ts";
import { linePath, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";
import { priceTicks, utcDate } from "./taoPrice.ts";
import type { BtcDay } from "../btcDaily";
import type { LiveMids } from "../live";

/** The first day the read asks for: Feb 26, 2023, Hyperliquid's first ETH and BTC daily candles with volume (the days
 * before it are filled in, with no volume; btcDaily.ts btcDays keeps traded days only). */
export const ETH_FROM = Date.UTC(2023, 1, 26);

/** Hyperliquid's ETH daily closes, traded days, oldest first: [UTC day number, close]. */
export type EthDaily = { days: BtcDay[] };

/** The ranges, and the days in each, counted back from the latest day (that day is day 1). ALL: every day. */
export type EthBtcRange = "3M" | "1Y" | "ALL";
export const ETH_BTC_RANGES: EthBtcRange[] = ["3M", "1Y", "ALL"];
export const ETH_BTC_RANGE_DAYS: Record<EthBtcRange, number> = { "3M": 90, "1Y": 365, ALL: Infinity };
export const ETH_BTC_DEFAULT: EthBtcRange = "1Y";
/** The ratio change tile's windows, in days before today: two columns, so a change like "+10.5%" fits the tile on a
 * 320 px phone and in a fifth of a 1080 px panel (three did not, Dec 15, 2026). */
export const CHANGE_DAYS = [30, 365] as const;
/** The average line's length, in daily ratios. */
export const AVG_DAYS = 200;
/** The volatility tile's window, in daily returns. */
export const VOL_DAYS = 30;
/** Days in a year, for annualising a daily volatility (crypto trades every day). */
export const YEAR_DAYS = 365;
/** The legend keys and the unit over the chart. */
export const ETH_BTC_KEYS = { ratio: "ETH/BTC", avg: "200D avg" } as const;
export const ETH_BTC_UNIT = "ETH in BTC";
/** Below this plot width the chart is the phone variant. */
export const ETH_BTC_PHONE_W = 600;

/**
 * Completed UTC days with both closes, as the browser gets them: the first day's number, then per day from it the ETH
 * and the BTC close (both null for a day either series lacks).
 */
export type EthBtcSeries = { d0: number; eth: (number | null)[]; btc: (number | null)[] };

const okClose = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/**
 * The two daily reads -> the days both have, completed only: a day counts once it had ended when each series was read
 * (both hourly), so a close is never the price at a read. null when no day is shared.
 */
export function ethBtcSeries(eth: BtcDay[], ethAsOf: number, btc: BtcDay[], btcAsOf: number): EthBtcSeries | null {
  const btcBy = new Map<number, number>();
  for (const [d, c] of btc) if ((d + 1) * DAY_MS <= btcAsOf && okClose(c)) btcBy.set(d, c);
  const rows: [number, number, number][] = [];
  for (const [d, c] of eth) {
    if ((d + 1) * DAY_MS > ethAsOf || !okClose(c)) continue;
    const b = btcBy.get(d);
    if (b !== undefined) rows.push([d, c, b]);
  }
  if (!rows.length) return null;
  rows.sort((a, b) => a[0] - b[0]);
  const d0 = rows[0][0];
  const len = rows[rows.length - 1][0] - d0 + 1;
  const e: (number | null)[] = new Array(len).fill(null);
  const b: (number | null)[] = new Array(len).fill(null);
  for (const [d, ec, bc] of rows) {
    e[d - d0] = ec;
    b[d - d0] = bc;
  }
  return { d0, eth: e, btc: b };
}

/** One day of the ratio: its UTC day, the two closes (or the live mids), ETH in BTC, and the ratio's 200D average at
 * that day (null before 200 ratios; today's live point takes yesterday's). */
export type EthBtcDay = { day: number; eth: number; btc: number; r: number; avg: number | null; live?: boolean };

/** The series' days with both closes, oldest first, each with its ratio and the mean of the last 200 daily ratios (by
 * reading: a missing day is skipped, never filled in). */
export function ethRatioDays(s: EthBtcSeries): EthBtcDay[] {
  const out: EthBtcDay[] = [];
  for (let i = 0; i < s.eth.length; i++) {
    const e = s.eth[i];
    const b = s.btc[i];
    if (!okClose(e) || !okClose(b)) continue;
    out.push({ day: s.d0 + i, eth: e, btc: b, r: e / b, avg: null });
  }
  const avg = movingAverage(
    out.map((d) => d.r),
    AVG_DAYS,
  );
  out.forEach((d, i) => (d.avg = avg[i]));
  return out;
}

/** ETH and BTC now: Hyperliquid's mids (the marks read's, then the live ones), each with its mark 24 hours ago. */
export type EthNow = { eth: number; btc: number; at: number; ethPrev: number | null; btcPrev: number | null };

/**
 * ETH and BTC at the live mids: both from the same live read, once it was read after the server's (`server.at`); the
 * marks 24 hours ago stay the server's. A live read without both mids leaves the server's. The server's own object when
 * nothing is newer (lib/hub/live.ts liveTaoBtc, for ETH).
 */
export function liveEthBtc(server: EthNow | null, hl: LiveMids | null): EthNow | null {
  const eth = hl ? hl.mids.get("ETH") : undefined;
  const btc = hl ? hl.mids.get("BTC") : undefined;
  if (!hl || eth === undefined || btc === undefined || !(eth > 0) || !(btc > 0) || (server && !(hl.t > server.at))) return server;
  if (server && eth === server.eth && btc === server.btc) return server;
  return { eth, btc, at: hl.t, ethPrev: server ? server.ethPrev : null, btcPrev: server ? server.btcPrev : null };
}

/** A change anchor: its key, the completed day it is measured from (its ratio, null when that day has none), the change. */
export type EthChange = { key: string; day: number; from: EthBtcDay | null; change: number | null };

export type EthBtcStats = {
  /** Today's UTC day: the now point's day, else the day after the last completed one. */
  today: number;
  /** The ratio now and its 24H change ((ETH / its mark 24 hours ago) over (BTC / its), less 1); null without prices. */
  now: { r: number; ch24: number | null; pair: EthNow } | null;
  changes: EthChange[];
  /** The latest 200D average (of completed days) and the ratio now against it. */
  avg: number | null;
  vsAvg: number | null;
  /** The highest and lowest daily ratio of the 365 completed days before today, and the ratio now against the high. */
  high: EthBtcDay | null;
  low: EthBtcDay | null;
  fromHigh: number | null;
  /** ETH's and BTC's 30D volatility (annualised) and the returns' span; null with fewer than 30 returns. */
  vol: { eth: number; btc: number; from: number; to: number } | null;
  /** The highest and lowest daily ratio over every day. */
  allHigh: EthBtcDay | null;
  allLow: EthBtcDay | null;
};

/** The sample standard deviation (n - 1) of a list, times the square root of 365. */
function annualVol(xs: number[]): number {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const v = xs.reduce((a, b) => a + (b - m) * (b - m), 0) / (xs.length - 1);
  return Math.sqrt(v * YEAR_DAYS);
}

/** The last `n` daily log returns of ETH and BTC, over consecutive UTC days only (a return never spans a missing day). */
function returns(days: EthBtcDay[], n: number): { eth: number[]; btc: number[]; from: number; to: number } | null {
  const eth: number[] = [];
  const btc: number[] = [];
  let from = 0;
  let to = 0;
  for (let i = days.length - 1; i > 0 && eth.length < n; i--) {
    const a = days[i - 1];
    const b = days[i];
    if (b.day - a.day !== 1) continue;
    if (!eth.length) to = b.day;
    from = b.day;
    eth.push(Math.log(b.eth / a.eth));
    btc.push(Math.log(b.btc / a.btc));
  }
  return eth.length < n ? null : { eth, btc, from, to };
}

/** Every tile's and How line's number. */
export function ethBtcStats(days: EthBtcDay[], pair: EthNow | null): EthBtcStats {
  const last = days.length ? days[days.length - 1] : null;
  const now =
    pair && pair.eth > 0 && pair.btc > 0
      ? {
          r: pair.eth / pair.btc,
          ch24: pair.ethPrev !== null && pair.btcPrev !== null && pair.ethPrev > 0 && pair.btcPrev > 0 ? pair.eth / pair.ethPrev / (pair.btc / pair.btcPrev) - 1 : null,
          pair,
        }
      : null;
  const today = pair ? Math.floor(pair.at / DAY_MS) : last ? last.day + 1 : 0;
  const by = new Map(days.map((d) => [d.day, d]));
  const changes = CHANGE_DAYS.map((n): EthChange => {
    const day = today - n;
    const from = by.get(day) ?? null;
    return { key: n === 365 ? "1Y" : `${n}D`, day, from, change: now && from ? now.r / from.r - 1 : null };
  });
  let high: EthBtcDay | null = null;
  let low: EthBtcDay | null = null;
  let allHigh: EthBtcDay | null = null;
  let allLow: EthBtcDay | null = null;
  for (const d of days) {
    if (!allHigh || d.r > allHigh.r) allHigh = d;
    if (!allLow || d.r < allLow.r) allLow = d;
    if (d.day < today - 365 || d.day >= today) continue;
    if (!high || d.r > high.r) high = d;
    if (!low || d.r < low.r) low = d;
  }
  const avg = last ? last.avg : null;
  const rv = returns(days, VOL_DAYS);
  return {
    today,
    now,
    changes,
    avg,
    vsAvg: now && avg !== null && avg > 0 ? now.r / avg - 1 : null,
    high,
    low,
    fromHigh: now && high ? now.r / high.r - 1 : null,
    vol: rv ? { eth: annualVol(rv.eth), btc: annualVol(rv.btc), from: rv.from, to: rv.to } : null,
    allHigh,
    allLow,
  };
}

/** ETH in BTC: 4 significant digits on a tile ("0.03094"), 5 in a line or a table ("0.030941"). */
export function ethRatioText(r: number | null | undefined, digits = 5): string {
  return sig(r, digits);
}

/** A volatility, from a fraction, no decimals ("61%"). */
export function volText(x: number | null | undefined): string {
  return x === null || x === undefined || !Number.isFinite(x) ? "n/a" : `${num(x * 100)}%`;
}

/**
 * The chart's points for a range: the completed days from the close N days before today on (the day the tiles' change
 * and the 1Y high count from, ethBtcStats, so the 1Y chart, its summary, the 1Y tile and How's "1Y vs" start on the
 * same close; review, Dec 15, 2026: the chart started a day later and its summary said -8.2% beside the tile's -9.7%),
 * then today's point at the price now (live, with yesterday's 200D average) when it is newer than the last completed
 * day. A price read before the last completed day ended adds no point: a close is never dropped for an older price,
 * and a day never shows twice.
 */
export function ethRangePoints(days: EthBtcDay[], s: EthBtcStats, range: EthBtcRange): EthBtcDay[] {
  const n = ETH_BTC_RANGE_DAYS[range];
  const from = Number.isFinite(n) ? s.today - n : -Infinity;
  const out = days.filter((d) => d.day >= from);
  const last = days.length ? days[days.length - 1] : null;
  if (s.now && (!last || s.today > last.day)) out.push({ day: s.today, eth: s.now.pair.eth, btc: s.now.pair.btc, r: s.now.r, avg: s.avg, live: true });
  return out;
}

/** What a range is called in the table's caption and the svg's summary. */
function rangeSpan(points: EthBtcDay[], range: EthBtcRange): string {
  return range === "3M" ? "the last 90 days" : range === "1Y" ? "the past year" : points.length ? `since ${utcDate(points[0].day * DAY_MS)}` : "every day";
}

/** The svg's hidden summary (its desc, never shown): one sentence from the range's own numbers. */
export function ethBtcAnswer(points: EthBtcDay[], s: EthBtcStats, range: EthBtcRange): string {
  if (!points.length) return "No ETH/BTC days in this range.";
  const a = points[0];
  const b = points[points.length - 1];
  const ch = b.r / a.r - 1;
  const avg = s.avg !== null ? `; 200D average ${ethRatioText(s.avg)}` : "";
  return `ETH/BTC ${rangeSpan(points, range)}: ${ethRatioText(b.r)} on ${utcDate(b.day * DAY_MS)}, ${ch >= 0 ? "up" : "down"} ${signedPct(Math.abs(ch), 1).replace(/^\+/, "")} from ${ethRatioText(a.r)} on ${utcDate(a.day * DAY_MS)}${avg}.`;
}

/** The table view: one row a day, newest first (day, ETH close, BTC close, ratio, 200D average); today's at the mids. */
export function ethBtcTable(points: EthBtcDay[], range: EthBtcRange): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  return {
    caption: `ETH and BTC daily closes in US dollars on Hyperliquid, ETH in BTC and its 200 day average, ${rangeSpan(points, range)}, newest first; today at the live mids`,
    columns: [{ label: "Day (UTC)" }, { label: "ETH", numeric: true }, { label: "BTC", numeric: true }, { label: "ETH/BTC", numeric: true }, { label: ETH_BTC_KEYS.avg, numeric: true }],
    rows: points
      .map((p) => [`${utcDate(p.day * DAY_MS)}${p.live ? ", live" : ""}`, usdPrice(p.eth), usdPrice(p.btc), ethRatioText(p.r), p.avg === null ? "new" : ethRatioText(p.avg)])
      .reverse(),
  };
}

/** How to read this: short labels and numbers. */
export function ethBtcHow(days: EthBtcDay[], s: EthBtcStats): { term: string; text: string }[] {
  return [
    { term: "Ratio", text: "ETH close over BTC close, same UTC day; today from the live mids" },
    { term: "Prices", text: "Hyperliquid's ETH and BTC perpetuals, UTC daily closes" },
    ...(s.now ? [{ term: "Now", text: `${ethRatioText(s.now.r)}, ${utcTime(s.now.pair.at)}` }] : []),
    ...s.changes.map((c) => ({ term: `${c.key} vs`, text: c.from ? `${utcDate(c.day * DAY_MS)} close, ${ethRatioText(c.from.r)}` : `${utcDate(c.day * DAY_MS)}, no close` })),
    ...(s.avg !== null ? [{ term: ETH_BTC_KEYS.avg, text: `${ethRatioText(s.avg)}, mean of the last ${AVG_DAYS} completed days` }] : []),
    ...(s.high ? [{ term: "1Y high", text: `${ethRatioText(s.high.r)}, ${utcDate(s.high.day * DAY_MS)}` }] : []),
    ...(s.low ? [{ term: "1Y low", text: `${ethRatioText(s.low.r)}, ${utcDate(s.low.day * DAY_MS)}` }] : []),
    ...(s.vol
      ? [{ term: "Volatility 30D", text: `ETH ${volText(s.vol.eth)}, BTC ${volText(s.vol.btc)}; daily log returns ${utcDate(s.vol.from * DAY_MS)} to ${utcDate(s.vol.to * DAY_MS)}` }]
      : []),
    { term: "Method", text: "volatility is the returns' sample SD times the square root of 365" },
    ...(s.allHigh ? [{ term: "High", text: `${ethRatioText(s.allHigh.r)}, ${utcDate(s.allHigh.day * DAY_MS)}` }] : []),
    ...(s.allLow ? [{ term: "Low", text: `${ethRatioText(s.allLow.r)}, ${utcDate(s.allLow.day * DAY_MS)}` }] : []),
    ...(days.length ? [{ term: "Days", text: `${num(days.length)} since ${utcDate(days[0].day * DAY_MS)}` }] : []),
  ];
}

/**
 * The chart at a width (398 px tall, 278 on a phone: the Perps chart's heights, so a switch of view keeps
 * the panel's height): a right axis of round ratios, date ticks under the plot, the 200D average as a 1 px reference
 * line, the ratio as the 1.5 px cream price line with an end dot (the last point live). Solid lines that differ by
 * colour and weight, never dashes. One crosshair hit a day: the ratio, its change on the day before, the two prices and
 * the 200D average.
 */
export function layoutEthBtc(points: EthBtcDay[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const phone = W < ETH_BTC_PHONE_W;
  const PH = phone ? 240 : 360;
  const m0 = { t: 12, b: 26 };
  const H = m0.t + PH + m0.b;
  const n = points.length;
  if (!n) return emptyModel(W, H, "No days");
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    for (const v of [p.r, p.avg]) {
      if (v === null || !Number.isFinite(v)) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  const span = hi - lo || hi * 0.02;
  const y0 = lo - span * 0.06;
  const y1 = hi + span * 0.06;
  const Y = linear(y0, y1, m0.t + PH, m0.t);
  const yt = priceTicks(y0, y1, phone ? 4 : 6, (v) => Y(v) >= m0.t - 1 && Y(v) <= m0.t + PH - 6);
  const labels = yt.ticks.map((v) => axisNum(v, yt.step));
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 4, r: Math.ceil(labelW) + 18, t: m0.t, b: m0.b };
  const d0 = points[0].day;
  const d1 = points[n - 1].day;
  const X = linear(d0, d1 === d0 ? d0 + 1 : d1, m.l + 4, W - m.r - 8);
  const nodes: SvgNode[] = [];
  yt.ticks.forEach((v, k) => {
    const gy = r1(Y(v));
    if (gy < m.t - 1 || gy > H - m.b + 1) return;
    nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: "viz-grid" });
    nodes.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: labels[k], c: "t-tick" });
  });
  nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: m.t + PH, y2: m.t + PH, c: "viz-axis" });
  // date ticks, each kept inside the plot and 8 px from the one before
  const tt = timeTicks(d0 * DAY_MS, d1 * DAY_MS, phone ? 4 : 7);
  let lastRight = -Infinity;
  for (const tk of tt) {
    const half = textWidth(tk.label, 11) / 2;
    const tx = Math.max(m.l + half, Math.min(W - m.r - half, X(tk.t / DAY_MS)));
    if (tx - half < lastRight + 8) continue;
    lastRight = tx + half;
    nodes.push({ t: "text", x: r1(tx), y: H - 6, s: tk.label, c: "t-tick", a: "middle" });
  }
  const avg = linePath(points.map((p) => (p.avg === null ? null : [X(p.day), Y(p.avg)])));
  if (avg) nodes.push({ t: "path", d: avg, c: "snt-a200" });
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
      h: PH,
      cx: r1(xs[i]),
      cy: r1(Y(p.r)),
      dots: [{ x: r1(xs[i]), y: r1(Y(p.r)) }],
      tip: {
        value: ethRatioText(p.r),
        name: `${utcDate(p.day * DAY_MS)}, ${p.live ? "now (live mids)" : "close (UTC day)"}`,
        rows: [
          ...(prev ? [{ a: signedPct(p.r / prev.r - 1, 2), b: "vs previous day" }] : []),
          { a: usdPrice(p.eth), b: "ETH" },
          { a: usdPrice(p.btc), b: "BTC" },
          ...(p.avg !== null ? [{ key: "ref" as const, a: ethRatioText(p.avg), b: ETH_BTC_KEYS.avg }] : []),
        ],
      },
    };
  });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: m.t + PH } };
}

/** The view's Unavailable line, naming the read that failed (both answered but share no completed day: no days yet). */
export function ethBtcDown(ethOk: boolean, btcOk: boolean): string {
  if (ethOk && btcOk) return "Unavailable. No completed day has both an ETH and a BTC close yet.";
  const which = !ethOk && !btcOk ? "ETH and BTC" : !ethOk ? "ETH" : "BTC";
  return `Unavailable. Hyperliquid's ${which} daily candles did not answer.`;
}

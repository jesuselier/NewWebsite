// TAO perp (Dec 14, 2026, PLAN 3.3, market track B5): Hyperliquid's TAO perpetual in five tiles and one chart. Funding
// now and the open interest, volume and context fields come from the marks read the page already makes every minute
// (hub-marks-v4, no new request); the 7D, 30D and 90D funding from TAO's hourly funding history (hub-hl-tao-funding-v1,
// read hourly); the whales' net from the whale read (hub-whales-v6), behind a concentration guard. Every rate is shown
// as % a year (the hourly rate times 8,760), on the tiles and on the chart alike.
// Pure: data and a width in, plain values and a ChartModel out; run-time imports only from the hub's pure modules, by
// .ts path.
import { DAY_MS } from "../candles.ts";
import { compactUsd, num, share, signedCompactUsd, usdPrice, utcDay, utcTime } from "../format.ts";
import { AGE_NOTE_AFTER } from "../freshness.ts";
import { axisPct, linear, linTicks, tickCountFor, timeTicks } from "../viz/scale.ts";
import { colPath, r1, textWidth } from "../viz/marks.ts";
import { emptyModel, type ChartModel, type Hit, type SvgNode } from "../viz/model.ts";
import type { CoinLargest, CoinMark, CoinSplit, FundingRow, TaoPerpCtx } from "../types";

/** Hours in a year: an hourly rate times this is the rate a year (24 x 365). */
export const HOURS_A_YEAR = 8_760;
const HOUR_MS = 3_600_000;
/**
 * Hyperliquid's interest rate, the hourly funding when the perp trades at its oracle price: 0.01% every 8 hours, so
 * 0.00125% an hour (10.95% a year). The chart's reference line.
 */
export const RESTING_RATE = 0.0000125;

export type FundingRange = "7D" | "30D" | "90D";
export const FUNDING_RANGES: FundingRange[] = ["7D", "30D", "90D"];
/** Jesus left the default to the plan (Dec 14, 2026): the trader's 7D hourly view. */
export const FUNDING_DEFAULT: FundingRange = "7D";
/** Hours in each window: 7D is drawn hourly (168 columns), 30D and 90D one column a UTC day. */
export const WINDOW_HOURS: Record<FundingRange, number> = { "7D": 168, "30D": 720, "90D": 2_160 };
/** Days in the daily views (the last N UTC days, today so far included). */
export const DAILY_DAYS = 90;

/** The legend keys (2 words at most): columns in the long token when longs pay, the short token when shorts pay. */
export const FUNDING_KEYS = { longs: "Longs pay", shorts: "Shorts pay", rest: "Resting rate" } as const;

/** The whale guard: the net shows only with this many accounts or more on TAO... */
export const WHALE_MIN_ACCOUNTS = 3;
/** ...and only while no single account holds this share or more of the notional (both sides together; a side's own
 * figures need the same of that side). */
export const WHALE_MAX_SHARE = 0.5;

// ---------- the numbers

/** A rate a year, from an hourly rate (a fraction): the hourly rate times 8,760. */
export function yearly(rate: number): number {
  return rate * HOURS_A_YEAR;
}

/**
 * A rate a year as the panel writes it, from a fraction: two decimals ("10.95%", "-12.47%"), three under 0.1% so a
 * small mean is not "0.00%" ("0.004%"); a minus for negative, no plus (a rate, not a change). n/a when unknown.
 */
export function yearPct(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  const p = Math.abs(x) * 100;
  const body = p.toFixed(p > 0 && p < 0.1 ? 3 : 2);
  return `${x < 0 && Number(body) !== 0 ? "-" : ""}${body}%`;
}

/** An hourly rate as the panel writes it, five decimals of a percent ("0.00125%", "-0.01778%"). */
export function hourPct(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  const body = (Math.abs(x) * 100).toFixed(5);
  return `${x < 0 && Number(body) !== 0 ? "-" : ""}${body}%`;
}

/** A window's mean: the hourly rows paid in the last `hours` hours up to the newest row, their mean rate, and how many. */
export type WindowMean = { hours: number; n: number; mean: number | null; from: number | null; to: number | null; positive: number };

/**
 * The mean hourly rate over the last `hours` hour slots ending at the newest row (168 for 7D, 720 for 30D, 2,160 for
 * 90D): every row paid in the window counts once, a missing hour is left out (never filled in), so `n` says how many
 * of the window's hours it is over. null with no row in the window.
 */
export function windowMean(rows: FundingRow[], hours: number): WindowMean {
  if (!rows.length) return { hours, n: 0, mean: null, from: null, to: null, positive: 0 };
  const to = rows[rows.length - 1][0];
  const after = to - hours * HOUR_MS;
  let sum = 0;
  let n = 0;
  let positive = 0;
  let from: number | null = null;
  for (let i = rows.length - 1; i >= 0 && rows[i][0] > after; i--) {
    sum += rows[i][1];
    n++;
    if (rows[i][1] > 0) positive++;
    from = rows[i][0];
  }
  return { hours, n, mean: n ? sum / n : null, from, to, positive };
}

/** The UTC day number of a time in ms. */
const dayOf = (ms: number) => Math.floor(ms / DAY_MS);

/**
 * What the browser gets (about 4 KB): the last 168 hour slots as one rate a slot from the first one (null for an hour
 * with no row: a gap), and the last 90 UTC days, today so far included, as each day's mean hourly rate and its number
 * of hours (null and 0 for a day with no row). A day is the UTC day of the hour paid.
 */
export type FundingSeries = {
  /** The first hourly slot (ms) and one rate a slot after it. */
  h0: number;
  hourly: (number | null)[];
  /** The first day's number (whole days since Jan 1, 1970) and per day its mean rate and its hours. */
  d0: number;
  daily: (number | null)[];
  hours: number[];
};

/** A rate as it travels: 8 significant digits (a mean of Hyperliquid's 10 decimal rates needs no more). */
const trim = (x: number) => Number(x.toPrecision(8));

/** The cached hourly rows -> the browser's series (FundingSeries). null without a row. */
export function fundingSeries(rows: FundingRow[]): FundingSeries | null {
  if (!rows.length) return null;
  const last = rows[rows.length - 1][0];
  const h0 = last - (WINDOW_HOURS["7D"] - 1) * HOUR_MS;
  const hourly: (number | null)[] = new Array(WINDOW_HOURS["7D"]).fill(null);
  const today = dayOf(last);
  const d0 = today - (DAILY_DAYS - 1);
  const sums: number[] = new Array(DAILY_DAYS).fill(0);
  const hours: number[] = new Array(DAILY_DAYS).fill(0);
  for (const [t, rate] of rows) {
    const i = Math.round((t - h0) / HOUR_MS);
    if (i >= 0 && i < hourly.length) hourly[i] = rate;
    const d = dayOf(t) - d0;
    if (d >= 0 && d < DAILY_DAYS) {
      sums[d] += rate;
      hours[d]++;
    }
  }
  return { h0, hourly, d0, daily: sums.map((s, i) => (hours[i] ? trim(s / hours[i]) : null)), hours };
}

/** One column of the chart: its time (the hour paid, or the UTC day's start), its rate an hour, and for a day its hours. */
export type FundingPoint = { t: number; rate: number | null; hours?: number; today?: boolean };

/** The range's columns: 168 hours for 7D, the last 30 or 90 UTC days (today so far last) for 30D and 90D. */
export function fundingPoints(s: FundingSeries, range: FundingRange): FundingPoint[] {
  if (range === "7D") return s.hourly.map((rate, i) => ({ t: s.h0 + i * HOUR_MS, rate }));
  const n = range === "30D" ? 30 : DAILY_DAYS;
  const from = s.daily.length - n;
  const last = s.daily.length - 1;
  return s.daily.slice(from).map((rate, k) => ({ t: (s.d0 + from + k) * DAY_MS, rate, hours: s.hours[from + k], today: from + k === last }));
}

// ---------- the whales' net, behind the concentration guard

/**
 * The Whales net tile's state, from the TAO row of the whale read and its largest single account per side:
 * "none" (no tracked account holds TAO), "few" (fewer than 3 accounts), "concentrated" (one account holds half or more
 * of the TAO notional, both sides together), "unknown" (no largest account figure to check, so nothing is shown), or
 * "ok" with the net (long minus short, USD). `sides` carries each side's notional and accounts only when BOTH sides pass
 * the guard on their own (3 or more accounts and no account at half of the side or more): with the net shown, one
 * side's figure would give away the other's. The largest account's notional is used here and never returned.
 */
export type WhaleNet =
  | { state: "none" | "few" | "concentrated" | "unknown"; accounts: number }
  | { state: "ok"; accounts: number; net: number; sides: { long: number; longN: number; short: number; shortN: number } | null };

export function whaleNet(split: CoinSplit | undefined, largest: CoinLargest | undefined): WhaleNet {
  if (!split || split.accounts === 0) return { state: "none", accounts: 0 };
  const accounts = split.accounts;
  if (accounts < WHALE_MIN_ACCOUNTS) return { state: "few", accounts };
  if (!largest || !(largest.long >= 0) || !(largest.short >= 0)) return { state: "unknown", accounts };
  const gross = split.longUsd + split.shortUsd;
  // an account holds one position per coin on Hyperliquid, so its TAO notional is its long or its short
  if (!(gross > 0) || Math.max(largest.long, largest.short) >= WHALE_MAX_SHARE * gross) return { state: "concentrated", accounts };
  const sideOk = (usd: number, n: number, big: number) => n >= WHALE_MIN_ACCOUNTS && usd > 0 && big < WHALE_MAX_SHARE * usd;
  const both = sideOk(split.longUsd, split.longN, largest.long) && sideOk(split.shortUsd, split.shortN, largest.short);
  return {
    state: "ok",
    accounts,
    net: split.longUsd - split.shortUsd,
    sides: both ? { long: split.longUsd, longN: split.longN, short: split.shortUsd, shortN: split.shortN } : null,
  };
}

// ---------- the tiles

/** One tile as plain values (charts/TaoPerp.tsx renders it with StatTiles). */
export type PerpTile = { label: string; short?: string; value: string | null; sub?: string; tone?: "long" | "short" };

/** The TAO perp's numbers the tiles and How to read this need, from the marks read (its TAO row and taoPerp). */
export type PerpNow = {
  /** The marks read's time (ms). */
  at: number;
  funding: number | null;
  markPx: number;
  oraclePx: number | null;
  openInterest: number | null;
  dayNtlVlm: number | null;
  dayBaseVlm: number | null;
  maxLeverage: number | null;
};

/** The marks' TAO row and context -> PerpNow; null without a TAO row. */
export function perpNow(row: CoinMark | undefined, ctx: TaoPerpCtx | null, at: number): PerpNow | null {
  if (!row) return null;
  return {
    at,
    funding: ctx ? ctx.funding : null,
    markPx: row.markPx,
    oraclePx: ctx ? ctx.oraclePx : null,
    openInterest: row.openInterest,
    dayNtlVlm: row.dayNtlVlm,
    dayBaseVlm: ctx ? ctx.dayBaseVlm : null,
    maxLeverage: ctx ? ctx.maxLeverage : null,
  };
}

/** Open interest in USD: contracts times the mark (lib/hub/market.ts marketCoins' formula), or null. */
export function oiUsd(p: PerpNow): number | null {
  return p.openInterest === null ? null : p.openInterest * p.markPx;
}

const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;

/** The Whales net tile: the net and the account count, or the guard's state (never a number then). */
export function whaleTile(w: WhaleNet | null): PerpTile {
  const label = "Whales net";
  if (!w) return { label, value: null };
  switch (w.state) {
    case "ok": {
      const word = w.net > 0 ? "Net long" : w.net < 0 ? "Net short" : "Even";
      return { label, value: signedCompactUsd(w.net), tone: w.net > 0 ? "long" : w.net < 0 ? "short" : undefined, sub: `${word}, ${plural(w.accounts, "account", "accounts")}` };
    }
    case "none":
      return { label, value: "None", sub: "no tracked account" };
    case "few":
      return { label, value: "Guarded", sub: `${plural(w.accounts, "account", "accounts")}, needs 3` };
    case "concentrated":
      return { label, value: "Guarded", sub: "one account 50% or more" };
    default:
      return { label, value: null };
  }
}

/**
 * The five tiles: Funding now (the hour being accrued, a year; the hourly rate under it), Funding 7D avg (30D under
 * it), Open interest (USD; TAO under it, labelled Hyperliquid), Volume 24h (USD; Vol/OI under it) and Whales net.
 */
export function perpTiles(p: PerpNow | null, m7: WindowMean | null, m30: WindowMean | null, w: WhaleNet | null): PerpTile[] {
  const oi = p ? oiUsd(p) : null;
  const vol = p ? p.dayNtlVlm : null;
  return [
    { label: "Funding now", value: p && p.funding !== null ? yearPct(yearly(p.funding)) : null, sub: p && p.funding !== null ? `${hourPct(p.funding)} an hour` : undefined },
    {
      label: "Funding 7D avg",
      short: "Funding 7D",
      value: m7 && m7.mean !== null ? yearPct(yearly(m7.mean)) : null,
      sub: m30 && m30.mean !== null ? `30D avg ${yearPct(yearly(m30.mean))}` : undefined,
    },
    { label: "Open interest", short: "OI", value: oi !== null ? compactUsd(oi) : null, sub: p && p.openInterest !== null ? `${num(p.openInterest)} TAO, Hyperliquid` : undefined },
    { label: "Volume 24h", short: "Vol 24h", value: vol !== null ? compactUsd(vol) : null, sub: vol !== null && oi !== null && oi > 0 ? `Vol/OI ${num(vol / oi, 2)}` : undefined },
    whaleTile(w),
  ];
}

/** The panel's three reads. */
export type PerpSource = "marks" | "funding" | "whales";

/**
 * The panel's age note follows the read that turns clearly old first: the marks (funding now, open interest, volume),
 * TAO's funding history (the averages and the chart) or the whale read, each at its own source's age (AGE_NOTE_AFTER),
 * with that read's own time. A read that is missing altogether is left out (its numbers read n/a in place); null when
 * all three are missing (the panel's Unavailable cover).
 */
export function perpAge(reads: Partial<Record<PerpSource, number | null>>): { source: PerpSource; asOf: number } | null {
  let best: { source: PerpSource; asOf: number } | null = null;
  for (const source of ["marks", "funding", "whales"] as const) {
    const asOf = reads[source];
    if (asOf === null || asOf === undefined || !Number.isFinite(asOf)) continue;
    if (!best || asOf + AGE_NOTE_AFTER[source] < best.asOf + AGE_NOTE_AFTER[best.source]) best = { source, asOf };
  }
  return best;
}

// ---------- How to read this, the table, the svg's summary

/** "Dec 14, 21:00 UTC" for an hour. */
const hourText = (ms: number) => utcTime(ms);
/** "Dec 7, 22:00 to Dec 14, 21:00 UTC": two hours, UTC said once. */
const hourSpan = (from: number, to: number) => `${utcTime(from).replace(/ UTC$/, "")} to ${utcTime(to)}`;

/** How to read this: short labels and numbers. */
export function perpHow(
  p: PerpNow | null,
  means: { m7: WindowMean; m30: WindowMean; m90: WindowMean } | null,
  w: WhaleNet | null,
  tracked: number | null,
): { term: string; text: string }[] {
  const out: { term: string; text: string }[] = [{ term: "Funding", text: "paid hourly; positive, longs pay shorts; a year is the hourly rate x 8,760" }];
  if (p && p.funding !== null) {
    const paid = Math.floor(p.at / HOUR_MS) * HOUR_MS + HOUR_MS;
    out.push({ term: "Now", text: `${hourPct(p.funding)} an hour, accruing, paid ${hourText(paid)}` });
  }
  if (means) {
    for (const [term, m] of [["7D avg", means.m7], ["30D avg", means.m30], ["90D avg", means.m90]] as const) {
      out.push({
        term,
        text: m.mean === null || m.from === null || m.to === null ? "n/a" : `${yearPct(yearly(m.mean))}, ${num(m.n)} of ${num(m.hours)} hours, ${hourSpan(m.from, m.to)}`,
      });
    }
    out.push({
      term: "Hours positive",
      text: [means.m7, means.m30, means.m90].map((m, i) => `${["7D", "30D", "90D"][i]} ${m.n ? share(m.positive / m.n) : "n/a"}`).join(", "),
    });
  }
  out.push({ term: FUNDING_KEYS.rest, text: `${hourPct(RESTING_RATE)} an hour, ${yearPct(yearly(RESTING_RATE))} a year, Hyperliquid's interest rate` });
  out.push({ term: "30D and 90D", text: "one column a UTC day, the mean of its hourly rates; today so far" });
  if (p) {
    const oi = oiUsd(p);
    out.push({ term: "Open interest", text: oi !== null && p.openInterest !== null ? `${num(p.openInterest, 3)} TAO x mark ${usdPrice(p.markPx)}, ${compactUsd(oi)}` : "n/a" });
    out.push({ term: "Volume 24h", text: p.dayNtlVlm !== null ? `${compactUsd(p.dayNtlVlm)}${p.dayBaseVlm !== null ? `, ${num(p.dayBaseVlm)} TAO` : ""}, rolling 24 hours` : "n/a" });
    out.push({ term: "Mark, oracle", text: `${usdPrice(p.markPx)}, ${p.oraclePx !== null ? usdPrice(p.oraclePx) : "n/a"}` });
    if (p.maxLeverage !== null) out.push({ term: "Max leverage", text: `${num(p.maxLeverage)}x` });
    out.push({ term: "Read", text: utcTime(p.at) });
  }
  if (w) {
    out.push({ term: "Whales", text: `${plural(w.accounts, "account", "accounts")} hold TAO${tracked !== null ? ` of ${num(tracked)} tracked` : ""}` });
    if (w.state === "ok" && w.sides) {
      out.push({ term: "Long side", text: `${compactUsd(w.sides.long)}, ${plural(w.sides.longN, "account", "accounts")}` });
      out.push({ term: "Short side", text: `${compactUsd(w.sides.short)}, ${plural(w.sides.shortN, "account", "accounts")}` });
    } else if (w.state === "ok") {
      out.push({ term: "Sides", text: "not shown, a side is under the guard" });
    }
    out.push({ term: "Guard", text: "3 or more accounts, none at 50% or more; a side the same" });
  }
  out.push({ term: "Venue", text: "Hyperliquid's TAO perpetual only, one venue" });
  return out;
}

/** Words for each range in the table's caption and the svg's summary. */
const RANGE_SPAN: Record<FundingRange, string> = { "7D": "hourly over the last 7 days", "30D": "daily over the last 30 days", "90D": "daily over the last 90 days" };

/** A column's time as the table and the tooltip write it: "Dec 14, 21:00 UTC", or "Dec 14" ("Dec 14, 22 h so far"). */
function pointTime(p: FundingPoint): string {
  if (p.hours === undefined) return hourText(p.t);
  return p.today ? `${utcDay(p.t)}, ${num(p.hours)} h so far` : utcDay(p.t);
}

/** The table view: one row a column, newest first (time, rate an hour, % a year); a gap reads n/a. */
export function fundingTable(points: FundingPoint[], range: FundingRange): { caption: string; columns: { label: string; numeric?: boolean }[]; rows: string[][] } {
  const daily = range !== "7D";
  return {
    caption: `TAO funding on Hyperliquid, ${RANGE_SPAN[range]}, newest first${daily ? "; a day is the mean of its hourly rates" : ""}; positive, longs pay shorts`,
    columns: [{ label: daily ? "Day (UTC)" : "Time (UTC)" }, { label: daily ? "Mean an hour" : "Rate an hour", numeric: true }, { label: "% a year", numeric: true }],
    rows: points.map((p) => [pointTime(p), hourPct(p.rate), p.rate === null ? "n/a" : yearPct(yearly(p.rate))]).reverse(),
  };
}

/** The svg's hidden summary (its desc, never shown): one sentence from the range's own numbers. */
export function fundingAnswer(points: FundingPoint[], range: FundingRange): string {
  const known = points.filter((p): p is FundingPoint & { rate: number } => p.rate !== null);
  if (!known.length) return "No TAO funding in this range.";
  const last = known[known.length - 1];
  const mean = known.reduce((s, p) => s + p.rate, 0) / known.length;
  const longs = known.filter((p) => p.rate > 0).length;
  const unit = range === "7D" ? "hours" : "days";
  return `TAO funding on Hyperliquid, ${RANGE_SPAN[range]}: ${yearPct(yearly(last.rate))} a year at ${pointTime(last)}; the columns average ${yearPct(yearly(mean))} a year; longs paid in ${num(longs)} of ${num(known.length)} ${unit}.`;
}

// ---------- the chart

/** Below this plot width the chart is the phone variant (shorter). */
export const FUNDING_PHONE_W = 600;

/**
 * The chart at a width (260 px tall, 200 under a 600 px plot): columns from a zero line, up in the long token when longs
 * pay, down in the short token when shorts pay, each the column's rate a year; a thin neutral reference line (--viz-ref)
 * at the resting rate; a right axis of round % a year values, date ticks under the plot. One crosshair hit a column.
 * A gap (an hour or a day without a row) has no column and no hit.
 */
export function layoutFunding(points: FundingPoint[], width: number): ChartModel {
  const W = Math.max(240, Math.round(width));
  const H = W < FUNDING_PHONE_W ? 200 : 260;
  const n = points.length;
  const vals = points.map((p) => (p.rate === null ? null : yearly(p.rate)));
  const known = vals.filter((v): v is number => v !== null);
  if (!n || !known.length) return emptyModel(W, H, "No funding");
  const rest = yearly(RESTING_RATE);
  const lo0 = Math.min(0, rest, ...known);
  const hi0 = Math.max(0, rest, ...known);
  const span = hi0 - lo0 || 0.01;
  const m0 = { t: 10, b: 26 };
  const PH = H - m0.t - m0.b;
  const yt = linTicks(lo0 - span * 0.04, hi0 + span * 0.04, Math.min(6, tickCountFor(PH, 36)));
  const labels = yt.ticks.map((v) => axisPct(v, yt.step));
  const labelW = Math.max(...labels.map((s) => textWidth(s, 11)));
  const m = { l: 4, r: Math.ceil(labelW) + 14, t: m0.t, b: m0.b };
  const Y = linear(yt.lo, yt.hi, m.t + PH, m.t);
  const plotW = W - m.l - m.r;
  const slot = plotW / n;
  const X = (i: number) => m.l + slot * (i + 0.5);
  const thick = slot >= 3 ? slot * 0.7 : Math.max(0.8, slot - 0.4);
  const nodes: SvgNode[] = [];
  yt.ticks.forEach((v, k) => {
    const gy = r1(Y(v));
    if (v !== 0) nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: gy, y2: gy, c: "viz-grid" });
    nodes.push({ t: "text", x: W - m.r + 8, y: r1(gy + 4), s: labels[k], c: "t-tick" });
  });
  // date ticks: days for 7D and 30D, months for 90D, each kept inside the plot and 8 px from the one before
  const t0 = points[0].t;
  const t1 = points[n - 1].t;
  const tt = timeTicks(t0, t1, W < FUNDING_PHONE_W ? 3 : 7);
  const xOf = (t: number) => X(0) + ((t - t0) / Math.max(1, t1 - t0)) * (X(n - 1) - X(0));
  let lastRight = -Infinity;
  for (const tk of tt) {
    const half = textWidth(tk.label, 11) / 2;
    const tx = Math.max(m.l + half, Math.min(W - m.r - half, xOf(tk.t)));
    if (tx - half < lastRight + 8) continue;
    lastRight = tx + half;
    nodes.push({ t: "text", x: r1(tx), y: H - 7, s: tk.label, c: "t-tick", a: "middle" });
  }
  const y0 = Y(0);
  const hits: Hit[] = [];
  points.forEach((p, i) => {
    const v = vals[i];
    if (v === null || p.rate === null) return;
    const len = Math.abs(Y(v) - y0);
    const key = `f${i}`;
    if (v !== 0) nodes.push({ t: "path", d: colPath(X(i), y0, Math.max(1, len), thick, v > 0 ? 1 : -1), c: v > 0 ? "m-long" : "m-short", k: key });
    hits.push({
      key,
      x: r1(m.l + slot * i),
      y: m.t,
      w: r1(Math.max(1, slot)),
      h: PH,
      cx: r1(X(i)),
      cy: r1(v > 0 ? Y(v) : y0),
      tip: {
        value: `${yearPct(v)} a year`,
        name: pointTime(p),
        rows: [
          { key: v >= 0 ? "long" : "short", a: `${hourPct(p.rate)} an hour`, b: v > 0 ? FUNDING_KEYS.longs : v < 0 ? FUNDING_KEYS.shorts : "Nobody pays" },
          ...(p.hours !== undefined ? [{ a: `Mean of ${plural(p.hours, "hour", "hours")}`, b: p.today ? "today so far" : undefined }] : []),
        ],
      },
    });
  });
  // the zero line over the columns' square ends, the resting rate's thin neutral line over everything
  nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: r1(y0), y2: r1(y0), c: "viz-axis" });
  const ry = r1(Y(rest));
  nodes.push({ t: "line", x1: m.l, x2: W - m.r, y1: ry, y2: ry, c: "viz-ref" });
  return { w: W, h: H, nodes, hits, hitMode: "x", crosshair: { y0: m.t, y1: H - m.b } };
}

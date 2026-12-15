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
/** Days in the daily views (the last N UTC days, the newest row's day last). */
export const DAILY_DAYS = 90;

/** The chart's name and unit, shown over the plot (review fix, Dec 14, 2026: it was only the svg's hidden title). */
export const FUNDING_UNIT = "Funding, % a year";

/** The legend keys (2 words at most): columns in the long token when longs pay, the short token when shorts pay. */
export const FUNDING_KEYS = { longs: "Longs pay", shorts: "Shorts pay", rest: "Resting rate" } as const;

/** The whale guard: the net shows only with this many accounts or more on TAO... */
export const WHALE_MIN_ACCOUNTS = 3;
/** ...and only while, on each side, no single account holds this share or more of that side's notional (the B5 brief;
 * review fix, Dec 14, 2026: the build had tested it against both sides together). */
export const WHALE_MAX_SHARE = 0.5;

// ---------- the numbers

/** A rate a year, from an hourly rate (a fraction): the hourly rate times 8,760. */
export function yearly(rate: number): number {
  return rate * HOURS_A_YEAR;
}

/**
 * A signed percent with `decimals` decimals, from a fraction: "+" when longs pay, "-" when shorts pay (the axis's own
 * convention), no sign for zero. A rate that is not zero but rounds to zero at `decimals` keeps two significant digits
 * instead, so a small rate never reads as zero or loses its sign ("-0.00000046%", "+0.004%"; review fix, Dec 14,
 * 2026: "0.00000% an hour" stood under "-0.004%"). n/a when unknown.
 */
function signedRate(x: number | null | undefined, decimals: number): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  if (x === 0) return `${(0).toFixed(decimals)}%`;
  const p = Math.abs(x) * 100;
  let body = p.toFixed(decimals);
  if (Number(body) === 0) body = p.toFixed(Math.min(20, 1 - Math.floor(Math.log10(p)))).replace(/(\.\d*?[1-9])0+$/, "$1");
  return `${x < 0 ? "-" : "+"}${body}%`;
}

/** A rate a year as the panel writes it, from a fraction: two decimals, signed ("+10.95%", "-12.47%", "+0.004%"). */
export function yearPct(x: number | null | undefined): string {
  return signedRate(x, 2);
}

/** An hourly rate as the panel writes it, five decimals of a percent, signed ("+0.00125%", "-0.01778%"). */
export function hourPct(x: number | null | undefined): string {
  return signedRate(x, 5);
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
 * with no row: a gap), and the last 90 UTC days, the newest day's row included, as each day's mean hourly rate and its
 * number of hours (null and 0 for a day with no row). A day is the UTC day of the hour paid. `at` is when the hourly
 * read was made: its UTC day, or the newest row's day when that is later (the daily read, served apart, can be the
 * newer one), is the one day "so far" while it has fewer than 24 hours paid (integration fixes, Dec 15, 2026: at 00:02
 * UTC a complete Dec 14, the newest row's day, read "24 h so far").
 */
export type FundingSeries = {
  /** The first hourly slot (ms) and one rate a slot after it. */
  h0: number;
  hourly: (number | null)[];
  /** The first day's number (whole days since Jan 1, 1970) and per day its mean rate and its hours. */
  d0: number;
  daily: (number | null)[];
  hours: number[];
  /** The read's time (ms). */
  at: number;
};

/** A UTC day has this many funding hours once it is over (00:00 to 23:00 UTC). */
const DAY_HOURS = 24;

/** A rate as it travels: 8 significant digits (a mean of Hyperliquid's 10 decimal rates needs no more). */
const trim = (x: number) => Number(x.toPrecision(8));

/** The cached hourly rows and the read's time -> the browser's series (FundingSeries). null without a row. */
export function fundingSeries(rows: FundingRow[], at: number): FundingSeries | null {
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
  return { h0, hourly, d0, daily: sums.map((s, i) => (hours[i] ? trim(s / hours[i]) : null)), hours, at };
}

/**
 * One column of the chart: its time (the hour paid, or the UTC day's start), its rate an hour, and for a day its hours;
 * `today` marks the read's own UTC day while it has fewer than 24 hours paid (it reads "so far").
 */
export type FundingPoint = { t: number; rate: number | null; hours?: number; today?: boolean };

/**
 * The range's columns: 168 hours for 7D, the last 30 or 90 UTC days for 30D and 90D. Only the open UTC day, while it has
 * fewer than 24 hours paid, is marked today ("so far"); a day that is over reads its plain date, the newest one too (at
 * 00:02 UTC, all 24 of yesterday's hours paid and none of today's yet). The open day is the read's own, or the newest
 * row's when that is later: the 90 day read can be newer than the hourly one, both served while they refresh, and then
 * brings the first hour of a day the hourly read has not reached (integration fix round, Dec 15, 2026).
 */
export function fundingPoints(s: FundingSeries, range: FundingRange): FundingPoint[] {
  if (range === "7D") return s.hourly.map((rate, i) => ({ t: s.h0 + i * HOUR_MS, rate }));
  const n = range === "30D" ? 30 : DAILY_DAYS;
  const from = s.daily.length - n;
  const open = Math.max(dayOf(s.at), s.d0 + s.daily.length - 1);
  return s.daily.slice(from).map((rate, k) => ({ t: (s.d0 + from + k) * DAY_MS, rate, hours: s.hours[from + k], today: s.d0 + from + k === open && s.hours[from + k] < DAY_HOURS }));
}

// ---------- the whales' net, behind the concentration guard

/**
 * The Whales net tile's state, from the TAO row of the whale read and its largest single account per side:
 * "none" (no tracked account holds TAO), "few" (fewer than 3 accounts), "concentrated" (on a side, one account holds
 * half or more of that side's notional, or a side holds TAO in fewer than 3 accounts), "unknown" (no largest account
 * figure to check, so nothing is shown), or "ok" with the net (long minus short, USD) and each side's notional and
 * accounts (a side with no account reads 0). Every side that holds TAO passes the guard on its own then, so its total
 * is an aggregate of 3 or more accounts, none at half of it. The largest account's notional is used here and never
 * returned. The B5 brief's rule (review fix, Dec 14, 2026); PLAN section 1 had tested the largest account against both
 * sides together, which let the net show while one account held 87% of the long side.
 */
export type WhaleNet =
  | { state: "none" | "few" | "concentrated" | "unknown"; accounts: number }
  | { state: "ok"; accounts: number; net: number; long: number; longN: number; short: number; shortN: number };

export function whaleNet(split: CoinSplit | undefined, largest: CoinLargest | undefined): WhaleNet {
  if (!split || split.accounts === 0) return { state: "none", accounts: 0 };
  const accounts = split.accounts;
  if (accounts < WHALE_MIN_ACCOUNTS) return { state: "few", accounts };
  if (!largest || !(largest.long >= 0) || !(largest.short >= 0)) return { state: "unknown", accounts };
  // an account holds one position per coin on Hyperliquid, so its TAO notional is on one side; a side with no notional
  // has nothing to give away, a side with some needs 3 accounts or more and its largest under half of it
  const sidePasses = (usd: number, n: number, big: number) => (usd > 0 ? n >= WHALE_MIN_ACCOUNTS && big < WHALE_MAX_SHARE * usd : big === 0);
  if (!(split.longUsd + split.shortUsd > 0) || !sidePasses(split.longUsd, split.longN, largest.long) || !sidePasses(split.shortUsd, split.shortN, largest.short)) {
    return { state: "concentrated", accounts };
  }
  return { state: "ok", accounts, net: split.longUsd - split.shortUsd, long: split.longUsd, longN: split.longN, short: split.shortUsd, shortN: split.shortN };
}

// ---------- the tiles

/** One tile as plain values (charts/TaoPerp.tsx renders it with StatTiles): `unit` a small muted unit after the value
 * ("a year", StatTiles' TileUnit). */
export type PerpTile = { label: string; short?: string; value: string | null; unit?: string; sub?: string; tone?: "long" | "short" };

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

/**
 * The Whales net tile: the net (in its side's colour) and the account count, or the guard's state (never a number
 * then). Every sub fits one line in the narrowest tile, a five tile row on an 880 px panel (review fix, Dec 14, 2026),
 * so the guard tripping at a refresh never changes the row's height; the sign and colour say which way the net leans.
 */
export function whaleTile(w: WhaleNet | null): PerpTile {
  const label = "Whales net";
  if (!w) return { label, value: null };
  switch (w.state) {
    case "ok":
      return { label, value: signedCompactUsd(w.net), tone: w.net > 0 ? "long" : w.net < 0 ? "short" : undefined, sub: plural(w.accounts, "account", "accounts") };
    case "none":
      return { label, value: "None", sub: "no tracked account" };
    case "few":
      return { label, value: "Guarded", sub: `${plural(w.accounts, "account", "accounts")}, needs 3` };
    case "concentrated":
      return { label, value: "Guarded", sub: "concentrated side" };
    default:
      return { label, value: null };
  }
}

/** The funding tiles' unit, after their value (review fix, Dec 14, 2026: "% a year" was nowhere on the panel). */
export const YEAR_UNIT = "a\u00a0year";

/**
 * The five tiles: Funding now (the hour being accrued, % a year; the hourly rate under it), Funding 7D avg (% a year;
 * the 30D avg under it), Open interest (USD; TAO under it; the key row's source line names Hyperliquid, so the sub
 * fits one line on a phone: review fix, Dec 14, 2026), Volume 24h (USD; Vol/OI under it) and Whales net. Each sub fits
 * one line on a 390 px phone (charts-bittensor.css .tp-p: two tiles a row there, Whales net across both); "an hour"
 * stays together where a 320 px phone wraps it. A tile whose read is missing is left out, never an n/a (final review
 * fixes, Dec 15, 2026: without the funding history Funding 7D avg read n/a; four tiles then, charts-bittensor.css).
 */
export function perpTiles(p: PerpNow | null, m7: WindowMean | null, m30: WindowMean | null, w: WhaleNet | null): PerpTile[] {
  const oi = p ? oiUsd(p) : null;
  const vol = p ? p.dayNtlVlm : null;
  const now = p && p.funding !== null ? p.funding : null;
  const all: PerpTile[] = [
    { label: "Funding now", value: now !== null ? yearPct(yearly(now)) : null, unit: now !== null ? YEAR_UNIT : undefined, sub: now !== null ? `${hourPct(now)} an\u00a0hour` : undefined },
    {
      label: "Funding 7D avg",
      short: "Funding 7D",
      value: m7 && m7.mean !== null ? yearPct(yearly(m7.mean)) : null,
      unit: m7 && m7.mean !== null ? YEAR_UNIT : undefined,
      sub: m30 && m30.mean !== null ? `30D avg ${yearPct(yearly(m30.mean))}` : undefined,
    },
    { label: "Open interest", short: "OI", value: oi !== null ? compactUsd(oi) : null, sub: p && p.openInterest !== null ? `${num(p.openInterest)} τ` : undefined },
    { label: "Volume 24h", short: "Vol 24h", value: vol !== null ? compactUsd(vol) : null, sub: vol !== null && oi !== null && oi > 0 ? `Vol/OI ${num(vol / oi, 2)}` : undefined },
    whaleTile(w),
  ];
  return all.filter((t) => t.value !== null);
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

/**
 * How to read this: label and number lines only (review fix, Dec 14, 2026: the funding, daily column, guard and venue
 * wording lines went; the footer definitions carry them).
 */
export function perpHow(
  p: PerpNow | null,
  means: { m7: WindowMean; m30: WindowMean; m90: WindowMean } | null,
  w: WhaleNet | null,
  tracked: number | null,
): { term: string; text: string }[] {
  const out: { term: string; text: string }[] = [];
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
  out.push({ term: FUNDING_KEYS.rest, text: `${hourPct(RESTING_RATE)} an hour, ${yearPct(yearly(RESTING_RATE))} a year` });
  if (p) {
    const oi = oiUsd(p);
    out.push({ term: "Open interest", text: oi !== null && p.openInterest !== null ? `${num(p.openInterest, 3)} τ x mark ${usdPrice(p.markPx)}, ${compactUsd(oi)}` : "n/a" });
    out.push({ term: "Volume 24h", text: p.dayNtlVlm !== null ? `${compactUsd(p.dayNtlVlm)}${p.dayBaseVlm !== null ? `, ${num(p.dayBaseVlm)} τ` : ""}, rolling 24 hours` : "n/a" });
    out.push({ term: "Mark, oracle", text: `${usdPrice(p.markPx)}, ${p.oraclePx !== null ? usdPrice(p.oraclePx) : "n/a"}` });
    if (p.maxLeverage !== null) out.push({ term: "Max leverage", text: `${num(p.maxLeverage)}x` });
    out.push({ term: "Read", text: utcTime(p.at) });
  }
  if (w) {
    out.push({ term: "Whales", text: `${plural(w.accounts, "account", "accounts")} hold TAO${tracked !== null ? ` of ${num(tracked)} tracked` : ""}` });
    if (w.state === "ok") {
      out.push({ term: "Long side", text: w.longN ? `${compactUsd(w.long)}, ${plural(w.longN, "account", "accounts")}` : "no account" });
      out.push({ term: "Short side", text: w.shortN ? `${compactUsd(w.short)}, ${plural(w.shortN, "account", "accounts")}` : "no account" });
    }
  }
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

/**
 * The svg's hidden summary (its desc, never shown): one sentence from the range's own numbers. The average is over the
 * hours shown, a day's mean weighted by its hours (final review fixes, Dec 15, 2026: a plain mean of the daily means
 * let 2 hours of a new UTC day count as much as a full one, and 30D read -0.39% a year beside the tile's +0.30%). "No
 * TAO funding" only for a read that answered with no rows; a read that failed shows no chart (TaoPerp.tsx, FUNDING_DOWN).
 */
export function fundingAnswer(points: FundingPoint[], range: FundingRange): string {
  const known = points.filter((p): p is FundingPoint & { rate: number } => p.rate !== null);
  if (!known.length) return "No TAO funding in this range.";
  const last = known[known.length - 1];
  let hours = 0;
  let sum = 0;
  for (const p of known) {
    const h = p.hours === undefined ? 1 : p.hours;
    hours += h;
    sum += p.rate * h;
  }
  const mean = hours > 0 ? sum / hours : 0;
  const longs = known.filter((p) => p.rate > 0).length;
  const unit = range === "7D" ? "hours" : "days";
  return `TAO funding on Hyperliquid, ${RANGE_SPAN[range]}: ${yearPct(yearly(last.rate))} a year at ${pointTime(last)}; the ${num(hours)} hours shown average ${yearPct(yearly(mean))} a year; longs paid in ${num(longs)} of ${num(known.length)} ${unit}.`;
}

/** In place of the chart when TAO's funding history did not answer (the tiles and How to read this keep the marks). */
export const FUNDING_DOWN = "Unavailable. Hyperliquid's funding history did not answer, so no funding chart is shown.";

// ---------- the chart

/** Below this plot width the chart is the phone variant (shorter). */
export const FUNDING_PHONE_W = 600;
/**
 * The most date ticks on a phone's plot. 5, not 3 (integration fixes, Dec 15, 2026): a 7 day axis has 3 or 4 even
 * days, so with 3 timeTicks fell to one tick a week and a 390 px phone showed a single date under 168 hourly columns;
 * a 30 day axis has 4 or 5 weekly days, so with 4 it fell to two weeks a tick, 2 dates on 52 days of 2026 (fix round).
 * 7D keeps its 2 day step and 90D its months.
 */
export const FUNDING_PHONE_TICKS = 5;

/**
 * The date labels under the plot, between x0 and x1: the most of `max` ticks (lib/hub/viz/scale.ts timeTicks) whose
 * labels all fit, each kept inside the plot and 8 px from the one before. Only an end label may be left out: the first
 * or the last, when pushing it in from the plot's edge brings it within 8 px of its neighbour (a 7 day axis starting or
 * ending at 00:00 UTC on a 320 px phone); any other label that would not fit takes fewer ticks of a wider step, never
 * an uneven run with one left out in the middle. The first label shown carries its year (a bare "Nov" after a left out
 * "Oct 2026" would not), as the TAO DCA's dateMarks (lib/hub/charts/dca.ts).
 */
export function fundingTicks(t0: number, t1: number, xOf: (t: number) => number, x0: number, x1: number, max: number): { x: number; s: string }[] {
  for (let k = max; k >= 1; k--) {
    const ticks = timeTicks(t0, t1, k);
    const out: { x: number; s: string; half: number; nudged: boolean }[] = [];
    let fits = true;
    for (let i = 0; i < ticks.length; i++) {
      const s = !out.length && !/\d/.test(ticks[i].label) ? `${ticks[i].label} ${new Date(ticks[i].t).getUTCFullYear()}` : ticks[i].label;
      const half = textWidth(s, 11) / 2;
      const at = xOf(ticks[i].t);
      const x = Math.max(x0 + half, Math.min(x1 - half, at));
      const prev = out[out.length - 1];
      if (prev && x - half < prev.x + prev.half + 8) {
        if (i === 1 && prev.nudged) {
          // the first, pushed in from the left edge, is left out; this one is placed again as the first shown
          out.pop();
          i--;
          continue;
        }
        if (i === ticks.length - 1 && x < at) break;
        fits = false;
        break;
      }
      out.push({ x, s, half, nudged: x > at });
    }
    if (fits && out.length) return out.map(({ x, s }) => ({ x, s }));
  }
  return [];
}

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
  // no funding history: the hub's words for a chart without data (never "no funding", which reads as a zero rate)
  if (!n || !known.length) return emptyModel(W, H, "No readings");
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
  const xOf = (t: number) => X(0) + ((t - t0) / Math.max(1, t1 - t0)) * (X(n - 1) - X(0));
  for (const tk of fundingTicks(t0, t1, xOf, m.l, W - m.r, W < FUNDING_PHONE_W ? FUNDING_PHONE_TICKS : 7)) {
    nodes.push({ t: "text", x: r1(tk.x), y: H - 7, s: tk.s, c: "t-tick", a: "middle" });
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
          ...(p.hours !== undefined ? [{ a: `Mean of ${plural(p.hours, "hour", "hours")}` }] : []),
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

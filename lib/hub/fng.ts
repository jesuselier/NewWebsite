// Bitcoin sentiment (the hub's first section): alternative.me's Crypto Fear & Greed Index, joined by UTC day with
// Hyperliquid's BTC daily closes. Pure: its only run-time import is the hub's own pure candle module, by its .ts path
// (the tests load it with Node's type stripping).
//
// - parseFng, btcDays: run INSIDE the cached reads (hub-fng-v1, hub-hl-btc-1d-v3 in lib/hub/sources-sentiment.ts); their
//   output shapes (FngData, BtcDaily) are what the cache holds: [day, value, class] and [day, close] tuples only, plus
//   each month's open (lib/hub/cycle.ts monthOpens, v3 since Dec 14, 2026).
// - joinDays, fngTiles, packDays / unpackDays: render time.
// alternative.me's terms allow use "as long as the attribution is given right next to the display of the data": the
// panel's header names it, and the info disclosure links its page.
import { DAY_MS } from "./candles.ts";
import type { MonthOpen } from "./cycle";
import type { Candle } from "./types";

export const FNG_URL = "https://api.alternative.me/fng/?limit=0&format=json";
export const FNG_PAGE = "https://alternative.me/crypto/fear-and-greed-index/";

class BadData extends Error {
  constructor(message: string) {
    super(`fng: ${message}`);
    this.name = "BadData";
  }
}

/** The index's five classes, fear to greed, in alternative.me's words (sentence case). */
export const FNG_CLASSES = ["Extreme fear", "Fear", "Neutral", "Greed", "Extreme greed"] as const;
/** The same classes in at most 9 characters, for phones (the full words stay for screen readers). */
export const FNG_CLASSES_SHORT = ["Ext fear", "Fear", "Neutral", "Greed", "Ext greed"] as const;
export type FngClass = 0 | 1 | 2 | 3 | 4;

/** One reading: [UTC day (whole days since Jan 1, 1970), value 0 to 100, its class as alternative.me gave it]. */
export type FngDay = [day: number, value: number, cls: FngClass];
/** Every reading alternative.me has, oldest first, one per UTC day. */
export type FngData = { days: FngDay[] };
/** A BTC daily close: [UTC day, close in USD]. The last is today's while that day is still open. */
export type BtcDay = [day: number, close: number];
/** Hyperliquid's BTC perpetual daily closes, oldest first, and the open of every month's first day (the BTC cycle
 * tiles' "This month", lib/hub/cycle.ts). */
export type BtcDaily = { days: BtcDay[]; opens: MonthOpen[] };
/** A day with both: [UTC day, BTC close, index value, class]. */
export type SentimentDay = [day: number, close: number, value: number, cls: FngClass];

const CLASS_BY_WORDS = new Map<string, FngClass>([
  ["extreme fear", 0],
  ["fear", 1],
  ["neutral", 2],
  ["greed", 3],
  ["extreme greed", 4],
]);

/** alternative.me's value_classification ("Extreme Fear") as a class, or null for words it has never used. */
export function fngClass(words: unknown): FngClass | null {
  if (typeof words !== "string") return null;
  return CLASS_BY_WORDS.get(words.trim().toLowerCase().replace(/\s+/g, " ")) ?? null;
}

/** Rows we could not read may be dropped, but never more than this share (a changed format fails the read instead). */
const MAX_BAD_SHARE = 0.01;
/** The index starts on Feb 1, 2018: a day before 2018 is not a real reading. */
const FIRST_DAY = Date.UTC(2018, 0, 1) / DAY_MS;

/**
 * `GET api.alternative.me/fng/?limit=0` -> every reading as [day, value, class], oldest first, one per UTC day. The
 * values and timestamps come as strings; each row's class is alternative.me's own word for it. Throws BadData (so the
 * last good entry is served) on a source error, no rows, a latest row that cannot be read, or more than 1% of rows
 * that cannot be (a value that is not a whole number from 0 to 100, a time before 2018, an unknown class).
 */
export function parseFng(raw: unknown): FngData {
  const r = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  const meta = r && typeof r.metadata === "object" && r.metadata !== null ? (r.metadata as Record<string, unknown>) : null;
  if (meta && meta.error) throw new BadData(`source error ${String(meta.error).slice(0, 80)}`);
  const rows = r && Array.isArray(r.data) ? (r.data as unknown[]) : null;
  if (!rows || !rows.length) throw new BadData("no readings");
  const byDay = new Map<number, FngDay>();
  let bad = 0;
  rows.forEach((row, i) => {
    const o = typeof row === "object" && row !== null ? (row as Record<string, unknown>) : {};
    const value = typeof o.value === "string" || typeof o.value === "number" ? Number(o.value) : NaN;
    const ts = typeof o.timestamp === "string" || typeof o.timestamp === "number" ? Number(o.timestamp) : NaN;
    const cls = fngClass(o.value_classification);
    const day = Math.floor(ts / 86_400);
    if (!Number.isInteger(value) || value < 0 || value > 100 || !Number.isFinite(ts) || day < FIRST_DAY || cls === null) {
      if (i === 0) throw new BadData("the latest reading cannot be read");
      bad++;
      return;
    }
    // newest first: a second row for a day already read is an older copy
    if (!byDay.has(day)) byDay.set(day, [day, value, cls]);
  });
  if (bad > rows.length * MAX_BAD_SHARE) throw new BadData(`${bad} of ${rows.length} readings cannot be read`);
  return { days: [...byDay.values()].sort((a, b) => a[0] - b[0]) };
}

/**
 * Daily candles -> [UTC day, close] (the cache keeps the close only), traded days only. Hyperliquid's BTC daily series
 * starts on Aug 19, 2020, but every candle before Feb 26, 2023 (921 days) has zero volume and zero trades: prices
 * filled in from a source it does not name. A candle with no volume is left out, so the chart shows only prices that
 * traded on Hyperliquid.
 */
export function btcDays(candles: Candle[]): BtcDay[] {
  return candles.filter((k) => k[5] > 0).map((k) => [Math.floor(k[0] / DAY_MS), k[4]]);
}

/** The days that have both a BTC close and a reading, oldest first. */
export function joinDays(fng: FngDay[], btc: BtcDay[]): SentimentDay[] {
  const reading = new Map<number, FngDay>();
  for (const d of fng) reading.set(d[0], d);
  const out: SentimentDay[] = [];
  for (const [day, close] of btc) {
    const f = reading.get(day);
    if (f) out.push([day, close, f[1], f[2]]);
  }
  return out;
}

export type FngTiles = { now: FngDay | null; yesterday: FngDay | null; week: FngDay | null; month: FngDay | null };

/**
 * The four tiles, by date (a missing day is n/a, never the next row): the latest reading, and the readings 1, 7 and
 * 30 days before it.
 */
export function fngTiles(days: FngDay[]): FngTiles {
  if (!days.length) return { now: null, yesterday: null, week: null, month: null };
  const by = new Map<number, FngDay>();
  for (const d of days) by.set(d[0], d);
  const now = days[days.length - 1];
  const at = (back: number) => by.get(now[0] - back) ?? null;
  return { now, yesterday: at(1), week: at(7), month: at(30) };
}

/**
 * The joined days as sent to the browser, column by column (about half the size of the rows): the first day, the
 * places where the next day is not the day after (row index, days on from the previous row), the closes, the values,
 * and the classes as one digit each.
 */
export type SentimentPack = { d0: number; gaps: [i: number, step: number][]; c: number[]; v: number[]; k: string };

export function packDays(days: SentimentDay[]): SentimentPack {
  const gaps: [number, number][] = [];
  for (let i = 1; i < days.length; i++) if (days[i][0] - days[i - 1][0] !== 1) gaps.push([i, days[i][0] - days[i - 1][0]]);
  return {
    d0: days.length ? days[0][0] : 0,
    gaps,
    c: days.map((d) => d[1]),
    v: days.map((d) => d[2]),
    k: days.map((d) => String(d[3])).join(""),
  };
}

export function unpackDays(p: SentimentPack): SentimentDay[] {
  const step = new Map(p.gaps);
  const out: SentimentDay[] = [];
  let day = p.d0;
  for (let i = 0; i < p.c.length; i++) {
    if (i > 0) day += step.get(i) ?? 1;
    const k = Number(p.k[i]);
    out.push([day, p.c[i], p.v[i], (k >= 0 && k <= 4 ? k : 2) as FngClass]);
  }
  return out;
}

/** "Sources and method" in the footer, the sentiment section's lines. Plain words, no dashes. */
export const SENTIMENT_DEFINITIONS: { term: string; text: string }[] = [
  { term: "Source", text: "alternative.me's Crypto Fear & Greed Index, read hourly; BTC daily closes from Hyperliquid's public API." },
  { term: "Fear & Greed", text: "A daily score from 0 (extreme fear) to 100 (extreme greed); each day's class is alternative.me's own." },
  { term: "Days", text: "UTC days with both a reading and a BTC close that traded on Hyperliquid (from Feb 26, 2023)." },
  // the panel's other two views (Dec 15, 2026): Perps and ETH/BTC
  { term: "Funding", text: "Each perp's Hyperliquid funding rate for the hour, x 8,760 a year; positive: longs pay shorts." },
  { term: "Perps totals", text: "Open interest (size x mark) and 24h volume over every listed main market perp but TAO, as of the page's last refresh." },
  { term: "ETH/BTC", text: "ETH daily close over BTC daily close, same UTC day, Hyperliquid perps; today at the live mids." },
];

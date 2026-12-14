// TAO DCA (Jesus, Dec 14, 2026: "TAO DCA calculator, how much would you have if you had dca'd would be nice"): if you
// had bought a fixed dollar amount of TAO on a schedule, what would you have now. The method, on the TAO price panel's
// own daily candles (hub-hl-tao-1d-v1: no new request, no new cache key), passed to the browser as a compact series of
// day numbers and closes:
// - the window starts on today's UTC day less the range (3, 6, 12 or 24 calendar months, clamped to the month's last
//   day), or on the first candle for ALL (Hyperliquid listed TAO on Feb 19, 2024); a range longer than the history is
//   not offered;
// - the first buy is on the window's first day, then every day, every 7 days, or on the same day of each calendar month
//   (clamped to the month's last day: Jan 31, Feb 28, Mar 31);
// - each buy pays the amount at that UTC day's close; a buy on today pays the current price (the live TAO mid in the
//   browser, the marks' mid or the latest close on the server); a day without a candle is skipped, never guessed;
// - no fees, no slippage. TAO bought = amount / price; invested = amount x buys; value = TAO held x the current price;
//   profit = value less invested (and over invested); average cost = invested / TAO held; the lump sum puts the same
//   total in at the first buy's price.
// Pure: run-time imports only from the hub's pure modules, by .ts path.
import { DAY_MS } from "./candles.ts";
import type { Candle } from "./types";

export type DcaEvery = "day" | "week" | "month";
export type DcaRange = "3M" | "6M" | "1Y" | "2Y" | "ALL";
export const DCA_EVERY: DcaEvery[] = ["day", "week", "month"];
export const DCA_RANGES: DcaRange[] = ["3M", "6M", "1Y", "2Y", "ALL"];
/** Calendar months in each range (ALL: from the first candle). */
export const DCA_MONTHS: Record<Exclude<DcaRange, "ALL">, number> = { "3M": 3, "6M": 6, "1Y": 12, "2Y": 24 };
/** The amount per buy, US dollars, in whole cents. */
export const DCA_MIN = 1;
export const DCA_MAX = 1_000_000;

export type DcaChoice = { amount: number; every: DcaEvery; range: DcaRange };
/** What the server renders, and what a reader starts from: $100 every week over 1Y. */
export const DCA_DEFAULT: DcaChoice = { amount: 100, every: "week", range: "1Y" };
/** The reader's last choice in this browser's localStorage (_components/dcaStore.ts). */
export const DCA_KEY = "swarm-hub-dca-v1";

/** Daily closes as the browser gets them: `d0` is the first candle's UTC day number (ms / DAY_MS), `c[i]` the close of
 * day d0 + i, or null for a day without a candle. */
export type DcaSeries = { d0: number; c: (number | null)[] };

/** The current TAO price and when it was read (ms): the buy on today pays it and the holdings are valued at it. */
export type DcaNow = { px: number; at: number };

const okPx = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/** The UTC day number of a time (ms). */
export function utcDayOf(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

/** The compact series from the daily candles (oldest first): day numbers and closes, a gap as null. */
export function dcaSeries(candles: readonly Candle[]): DcaSeries {
  if (!candles.length) return { d0: 0, c: [] };
  const d0 = utcDayOf(candles[0][0]);
  const c: (number | null)[] = [];
  for (const k of candles) {
    const i = utcDayOf(k[0]) - d0;
    if (i < c.length) continue;
    while (c.length < i) c.push(null);
    c.push(okPx(k[4]) ? k[4] : null);
  }
  return { d0, c };
}

/** The close of a UTC day, or null without a candle that day. */
export function closeOn(s: DcaSeries, day: number): number | null {
  const i = day - s.d0;
  return i >= 0 && i < s.c.length ? (s.c[i] ?? null) : null;
}

/**
 * The server's current price: Hyperliquid's TAO mid from the marks (the TAO price panel's Now) when it was read at or
 * after the candles, else the latest close at the candles' read time; null without either.
 */
export function dcaNow(mark: { px: number; asOf: number } | null, s: DcaSeries, candlesAsOf: number): DcaNow | null {
  let last: number | null = null;
  for (let i = s.c.length - 1; i >= 0 && last === null; i--) last = s.c[i] ?? null;
  const close = last !== null && candlesAsOf > 0 ? { px: last, at: candlesAsOf } : null;
  const m = mark && okPx(mark.px) && Number.isFinite(mark.asOf) ? { px: mark.px, at: mark.asOf } : null;
  if (m && (!close || m.at >= close.at)) return m;
  return close ?? m;
}

/**
 * An amount per buy from what a reader typed (or what storage kept): "$1,250.5" reads 1250.5. Rounded half up to
 * whole cents on the decimal digits (99.995 is 100.00, never 99.99 from binary floats). null when empty, not a plain
 * positive decimal, or outside 1 to 1,000,000.
 */
export function parseAmount(raw: unknown): number | null {
  const s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim().replace(/^\$\s*/, "").replace(/,/g, "") : "";
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2]) || s.length > 20) return null;
  const frac = (m[2] ?? "").padEnd(3, "0");
  const cents = Number(m[1] || "0") * 100 + Number(frac.slice(0, 2)) + (Number(frac[2]) >= 5 ? 1 : 0);
  const amount = cents / 100;
  return Number.isFinite(amount) && amount >= DCA_MIN && amount <= DCA_MAX ? amount : null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A stored choice (JSON {a, e, r}); each part that is missing or bad takes the default's. */
export function parseChoice(raw: string | null | undefined): DcaChoice {
  if (!raw) return DCA_DEFAULT;
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return DCA_DEFAULT;
  }
  if (!isObj(o)) return DCA_DEFAULT;
  const amount = parseAmount(o.a) ?? DCA_DEFAULT.amount;
  const every = DCA_EVERY.includes(o.e as DcaEvery) ? (o.e as DcaEvery) : DCA_DEFAULT.every;
  const range = DCA_RANGES.includes(o.r as DcaRange) ? (o.r as DcaRange) : DCA_DEFAULT.range;
  return amount === DCA_DEFAULT.amount && every === DCA_DEFAULT.every && range === DCA_DEFAULT.range ? DCA_DEFAULT : { amount, every, range };
}

/** What storage keeps of a choice. */
export function choiceText(c: DcaChoice): string {
  return JSON.stringify({ a: c.amount, e: c.every, r: c.range });
}

/** A day's day of the month (UTC). */
export function dayOfMonth(day: number): number {
  return new Date(day * DAY_MS).getUTCDate();
}

/** `months` calendar months after `day` (before, when negative), on day `dom` of that month or its last day. */
export function addMonths(day: number, months: number, dom = dayOfMonth(day)): number {
  const d = new Date(day * DAY_MS);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return utcDayOf(Date.UTC(y, m, Math.min(dom, last)));
}

/**
 * The window of a range ending today: its first day and the day of the month its monthly buys keep (today's for 3M to
 * 2Y: May 31 less 3 months starts on Feb 28 and buys on Mar 31; the first candle's for ALL). null when the window would
 * start before the first candle (the range is longer than the history) or there is no history.
 */
export function dcaWindow(today: number, range: DcaRange, firstDay: number): { start: number; dom: number } | null {
  if (!Number.isFinite(today) || !Number.isFinite(firstDay) || firstDay > today) return null;
  if (range === "ALL") return { start: firstDay, dom: dayOfMonth(firstDay) };
  const dom = dayOfMonth(today);
  const start = addMonths(today, -DCA_MONTHS[range], dom);
  return start >= firstDay ? { start, dom } : null;
}

/** The buy days from `start` to `end` (UTC day numbers, both included): every day, every 7 days, or monthly on `dom`. */
export function buyDays(start: number, end: number, every: DcaEvery, dom = dayOfMonth(start)): number[] {
  const out: number[] = [];
  if (!(end >= start)) return out;
  if (every === "month") {
    for (let k = 0; ; k++) {
      const d = k === 0 ? start : addMonths(start, k, dom);
      if (d > end) break;
      out.push(d);
    }
    return out;
  }
  const step = every === "week" ? 7 : 1;
  for (let d = start; d <= end; d += step) out.push(d);
  return out;
}

/** The ranges as the control offers them: a range longer than the history is shown, disabled. */
export function dcaRangeOptions(s: DcaSeries, today: number): { value: DcaRange; label: string; disabled: boolean }[] {
  return DCA_RANGES.map((r) => ({ value: r, label: r, disabled: !s.c.length || dcaWindow(today, r, s.d0) === null }));
}

/** The range shown: the one asked for when it is offered, else the default's, else the longest offered. */
export function pickRange(options: { value: DcaRange; disabled: boolean }[], wanted: DcaRange): DcaRange {
  const on = (r: DcaRange) => options.some((o) => o.value === r && !o.disabled);
  if (on(wanted)) return wanted;
  if (on(DCA_DEFAULT.range)) return DCA_DEFAULT.range;
  const last = [...options].reverse().find((o) => !o.disabled);
  return last ? last.value : wanted;
}

/** One buy: its day, the price it paid, the TAO it bought, and whether it paid today's current price. */
export type DcaBuy = { day: number; px: number; tao: number; live: boolean };

/** One day of the window: invested and TAO held after that day's buy, the day's price (today: the current price) and
 * the holdings' value at it (null without a candle that day). */
export type DcaPoint = { day: number; invested: number; tao: number; px: number | null; value: number | null; buy: boolean };

export type DcaResult = {
  /** The amount per buy, whole cents. */
  amount: number;
  every: DcaEvery;
  range: DcaRange;
  /** The window's first and last UTC days (the last is today). */
  start: number;
  today: number;
  now: DcaNow;
  buys: DcaBuy[];
  /** Buy days without a candle: skipped, nothing paid. */
  missed: number[];
  invested: number;
  tao: number;
  value: number;
  profit: number;
  /** value / invested - 1. */
  profitPct: number;
  avgCost: number;
  /** The same total all at the first buy's price. */
  lump: { day: number; px: number; tao: number; value: number; profit: number; profitPct: number };
  /** Every day of the window, oldest first. */
  points: DcaPoint[];
};

/**
 * The scenario at a current price: null for an amount outside 1 to 1,000,000, no history, no current price, a range
 * longer than the history, or a window in which no buy found a price.
 */
export function runDca(s: DcaSeries, now: DcaNow, choice: DcaChoice): DcaResult | null {
  const amount = parseAmount(choice.amount);
  if (amount === null || !s.c.length || !okPx(now.px) || !Number.isFinite(now.at)) return null;
  const today = utcDayOf(now.at);
  const win = dcaWindow(today, choice.range, s.d0);
  if (!win) return null;
  const isBuy = new Set(buyDays(win.start, today, choice.every, win.dom));
  const cents = Math.round(amount * 100);
  const buys: DcaBuy[] = [];
  const missed: number[] = [];
  const points: DcaPoint[] = [];
  let tao = 0;
  for (let d = win.start; d <= today; d++) {
    const live = d === today;
    const px = live ? now.px : closeOn(s, d);
    const buy = isBuy.has(d);
    if (buy && px === null) missed.push(d);
    else if (buy && px !== null) {
      const t = amount / px;
      tao += t;
      buys.push({ day: d, px, tao: t, live });
    }
    points.push({ day: d, invested: (cents * buys.length) / 100, tao, px, value: px === null ? null : tao * px, buy: buy && px !== null });
  }
  if (!buys.length) return null;
  const invested = (cents * buys.length) / 100;
  const value = tao * now.px;
  const b0 = buys[0];
  const lumpTao = invested / b0.px;
  const lumpValue = lumpTao * now.px;
  return {
    amount,
    every: choice.every,
    range: choice.range,
    start: win.start,
    today,
    now,
    buys,
    missed,
    invested,
    tao,
    value,
    profit: value - invested,
    profitPct: value / invested - 1,
    avgCost: invested / tao,
    lump: { day: b0.day, px: b0.px, tao: lumpTao, value: lumpValue, profit: lumpValue - invested, profitPct: lumpValue / invested - 1 },
    points,
  };
}

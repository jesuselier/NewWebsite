// TAO DCA (Jesus, Dec 14, 2026: "TAO DCA calculator, how much would you have if you had dca'd would be nice"): if you
// had bought a fixed dollar amount of TAO on a schedule, what would you have now. The method, on the TAO price panel's
// own daily candles (hub-hl-tao-1d-v1: no new request, no new cache key), passed to the browser as a compact series of
// day numbers and closes:
// - the window is the last 3, 6, 12 or 24 calendar months up to and including today (UTC), today counted as its last
//   day the way the TAO price panel counts today as day 1 of its ranges: it starts on tomorrow's date that many months
//   back (clamped to the month's last day), so 1Y on Dec 14, 2026 runs Dec 15, 2025 to Dec 14, 2026 (365 days, as TAO
//   price's 1Y) and has 12 monthly buys; ALL starts on the series' first day; a range longer than the history is not
//   offered;
// - the series is Hyperliquid's closes with the days before its first TAO candle (Feb 19, 2024) put in front from the
//   committed seed lib/hub/taoEarly.ts, MEXC spot TAO/USDT daily closes from Mar 4, 2023 (withEarly; Jesus, Dec 15,
//   2026: "for TAO DCA can we go further back, 2022 for the ALL"; there is no real traded TAO price for 2022, see
//   HUB-NOTES): Hyperliquid's from its first candle on, each day once, so ALL starts on Mar 4, 2023;
// - the first buy is on the window's first day, then every day, every 7 days, or on the same day of each calendar month
//   (clamped to the month's last day: Jan 31, Feb 28, Mar 31), so an N month window has N monthly buys;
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
/** Calendar months in each range (ALL: from the series' first day). */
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
 * day d0 + i, or null for a day without a candle. `h0`, only when earlier closes were put in front (withEarly): the
 * first day from Hyperliquid's candles; the days before it are the seed's (MEXC spot). */
export type DcaSeries = { d0: number; c: (number | null)[]; h0?: number };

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

/**
 * Hyperliquid's series with earlier closes put in front (lib/hub/taoEarly.ts: `{ d0: EARLY_D0, c: EARLY_TAO }`, passed
 * in by the server so the seed never ships in the browser's script): each day before Hyperliquid's first candle that
 * `early` has, then Hyperliquid's own series from its first candle on. Hyperliquid wins on any overlap (an early close
 * on or after its first day is never used, and a Hyperliquid day without a candle stays without one); a day neither has
 * between the two is null, never guessed (none for the seed, which ends the day before). Each day once: the result's
 * day d0 + i is c[i]. Without Hyperliquid days, or nothing earlier than them, the series as it is.
 */
export function withEarly(hl: DcaSeries, early: { d0: number; c: readonly (number | null)[] }): DcaSeries {
  if (!hl.c.length || !early.c.length || !Number.isInteger(early.d0) || early.d0 >= hl.d0) return hl;
  const head: (number | null)[] = [];
  for (let d = early.d0; d < hl.d0; d++) {
    const x = early.c[d - early.d0];
    head.push(okPx(x) ? x : null);
  }
  if (!head.some((x) => x !== null)) return hl;
  return { d0: early.d0, c: [...head, ...hl.c], h0: hl.d0 };
}

/**
 * The series as the page sends it (Dec 20, 2026): its first day, its length and h0 alone when the TAO price view's own
 * day rows give every close back (dcaFromDays), so TAO's daily closes travel once; else the series as it is.
 */
export type DcaWire = { d0: number; n: number; h0?: number } | DcaSeries;

/**
 * The series back from the page's data: each day's close is the TAO price view's first row on that UTC day (`days`:
 * [days after t0, o, h, l, c, v], oldest first, as the server made them, today's open candle included as dcaSeries
 * has it), null when that close is not a price or no row falls on the day.
 */
export function dcaFromDays(w: DcaWire, t0: number, days: readonly (readonly number[])[]): DcaSeries {
  if ("c" in w) return w;
  const c: (number | null)[] = new Array(w.n).fill(null);
  const seen = new Set<number>();
  for (const r of days) {
    const i = utcDayOf(t0 + r[0] * DAY_MS) - w.d0;
    if (i < 0 || i >= w.n || seen.has(i)) continue;
    seen.add(i);
    c[i] = okPx(r[4]) ? r[4] : null;
  }
  return w.h0 === undefined ? { d0: w.d0, c } : { d0: w.d0, c, h0: w.h0 };
}

/** The series for the page: its closes left out when dcaFromDays gives every one back exactly, else whole. */
export function dcaWire(s: DcaSeries, t0: number, days: readonly (readonly number[])[]): DcaWire {
  const w = s.h0 === undefined ? { d0: s.d0, n: s.c.length } : { d0: s.d0, n: s.c.length, h0: s.h0 };
  const back = dcaFromDays(w, t0, days).c;
  return back.every((x, i) => Object.is(x, s.c[i])) ? w : s;
}

/** The close of a UTC day, or null without a candle that day. */
export function closeOn(s: DcaSeries, day: number): number | null {
  const i = day - s.d0;
  return i >= 0 && i < s.c.length ? (s.c[i] ?? null) : null;
}

/**
 * The server's current price: Hyperliquid's TAO mid from the marks, the same price as the TAO price panel's Now tile,
 * whenever it was read on the candles' UTC day or later (before or after the candles, by seconds); else (marks from an
 * earlier UTC day) the latest close at the candles' read time; null without either.
 */
export function dcaNow(mark: { px: number; asOf: number } | null, s: DcaSeries, candlesAsOf: number): DcaNow | null {
  let last: number | null = null;
  for (let i = s.c.length - 1; i >= 0 && last === null; i--) last = s.c[i] ?? null;
  const close = last !== null && candlesAsOf > 0 ? { px: last, at: candlesAsOf } : null;
  const m = mark && okPx(mark.px) && Number.isFinite(mark.asOf) ? { px: mark.px, at: mark.asOf } : null;
  if (m && (!close || utcDayOf(m.at) >= utcDayOf(close.at))) return m;
  return close ?? m;
}

/** Spaces that group thousands: a plain space, a no-break space and a narrow no-break space ("1 250,50"). */
const GROUP_SPACE = /[ \u00a0\u202f]/g;

/**
 * An amount per buy from what a reader typed (or what storage kept), in US dollars:
 * - a decimal point: "1250.5", "$1,250.50" (commas between groups of three digits);
 * - a decimal comma, as the number pad of a comma locale types it (es-ES, pt-BR, de-DE, fr-FR): "12,50" or "12,5" (one
 *   or two digits after a single comma), "1.250,50" (dots between groups of three), "1 250,50" (spaces between them);
 *   "1,000" is a thousand, "1.000" is one, "0,995" is nothing (a group mark never follows a lone 0);
 * - anything else ("1,00,0", "1e3", "12.5.1", "1 2") is null.
 * The bounds, 1 to 1,000,000, are checked on the decimal as typed (0.995 is under $1, never $1.00), then it is rounded
 * half up to whole cents on its digits (99.995 is 100.00, never 99.99 from binary floats). null when empty.
 */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number" && !Number.isFinite(raw)) return null;
  let s = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim().replace(/^\$\s*/, "") : "";
  if (s.length > 20) return null;
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^[1-9]\d{0,2}(\.\d{3})+,\d{1,2}$/.test(s) || /^[1-9]\d{0,2}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[1-9]\d{0,2}([ \u00a0\u202f]\d{3})+([.,]\d{1,2})?$/.test(s)) s = s.replace(GROUP_SPACE, "").replace(",", ".");
  else if (/^\d*,\d{1,2}$/.test(s)) s = s.replace(",", ".");
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return null;
  const whole = Number(m[1] || "0");
  const frac = m[2] ?? "";
  // DCA_MIN is a whole number of dollars: under it whenever the whole part is
  if (whole < DCA_MIN || whole > DCA_MAX || (whole === DCA_MAX && /[1-9]/.test(frac))) return null;
  const f = frac.padEnd(3, "0");
  return (whole * 100 + Number(f.slice(0, 2)) + (Number(f[2]) >= 5 ? 1 : 0)) / 100;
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
 * The window of a range ending today (today its last day): its first day and the day of the month its monthly buys
 * keep. For 3M to 2Y both come from tomorrow, the window's open end: Dec 14 less 1Y starts on Dec 15 and buys on the
 * 15th; May 31 less 3M starts on Mar 1 and buys on the 1st; May 28 less 3M starts on Feb 28 (Feb 29 clamped) and buys
 * on the 29th, or the month's last day. So an N month window has exactly N monthly buys. ALL: the series' first day
 * and its day of the month. null when the window would start before the first candle (the range is longer than the history)
 * or there is no history.
 */
export function dcaWindow(today: number, range: DcaRange, firstDay: number): { start: number; dom: number } | null {
  if (!Number.isFinite(today) || !Number.isFinite(firstDay) || firstDay > today) return null;
  if (range === "ALL") return { start: firstDay, dom: dayOfMonth(firstDay) };
  const end = today + 1;
  const dom = dayOfMonth(end);
  const start = addMonths(end, -DCA_MONTHS[range], dom);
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
  /** The first day on Hyperliquid's closes when the window starts before it (the days before are the seed's MEXC spot
   * closes, DcaSeries.h0), else null. */
  h0: number | null;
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
    h0: s.h0 !== undefined && win.start < s.h0 ? s.h0 : null,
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

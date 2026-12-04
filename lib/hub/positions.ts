// How a top trader made the 30 days' PnL, from what it held (BUILD-SPEC 7.3). Pure: run-time imports only from the
// hub's other pure modules, by .ts path (the tests load it with Node's type stripping).
//
// The fills cannot answer it: Hyperliquid keeps only an account's latest 10,000 fills, which for a busy account is a
// few hours of a 30-day month. Its funding history can: every hour (older days summed by day) Hyperliquid pays or
// charges funding on every open perp position and records the signed size it was paid on (userFunding: coin, szi,
// usdc, fundingRate, nSamples), for the whole window. So the hub reads, per account:
//
//   1. its funding rows of the 30 days, compacted into a Book: per coin the signed size each hour (0 when it held
//      none), the funding it was paid, and its open notional by hour (from the payment: usdc / rate);
//   2. Hyperliquid's hourly candles of the coins it held most (by notional-hours);
//   3. and, at render time, positionsView: each priced coin's PnL from the price moves while held (size each hour x
//      that hour's price change), its runs (one per position, from open to flat), the peak size, the long and short
//      parts, the funding, and the lanes a detail draws (the coin's price every 6 hours with the runs on it).
//
// What it cannot see: a position opened and closed between two hourly samples, spot trades, and sub-accounts. The
// detail's "Explained" tile (this PnL plus funding, over the leaderboard's 30-day PnL) says how much of the headline
// the held positions account for; a market maker's turnover shows there as a low share.
import { DAY_MS } from "./candles.ts";
import type { Candle } from "./types";

export const HOUR_MS = 3_600_000;
/** The window: the 30 days before the read. */
export const POS_WINDOW_MS = 30 * DAY_MS;
/** userFunding answers at most this many rows per call. */
export const FUNDING_PAGE = 500;
/** Pages one cached part reads at most (each weighs up to 20 + 500 / 20 = 45). */
export const PART_PAGES = 5;
/** Hours in one of today's parts (a quarter of the day; the parts before the current one are final). */
export const QUARTER_H = 6;
/** Coins whose hourly size the 30-day history keeps (largest by notional-hours); the rest add to the totals only. */
export const KEEP_COINS = 12;
/** Coins priced per account (hourly candles read), largest by notional-hours. */
export const PRICED_COINS = 8;
/** Lanes a detail draws (the priced coins with the largest PnL, by absolute value). */
export const LANES = 4;
/** A lane's price line: one point every 8 hours (91 over 30 days). */
export const LANE_STEP_H = 8;
/** A busy account's history is read in final blocks of 5 days (aligned to the epoch), the days after the last one by day. */
export const BLOCK_DAYS = 5;
/** Runs listed under "Biggest trades". */
export const BEST_RUNS = 5;

/** Hyperliquid's weight of a userFunding answer: 20, plus 1 per 20 rows. */
export const fundingWeight = (rows: number) => 20 + Math.floor(rows / 20);
/** Hyperliquid's weight of a candleSnapshot answer: 20, plus 1 per 60 candles. */
export const candleWeight = (candles: number) => 20 + Math.floor(candles / 60);

class BadData extends Error {
  constructor(message: string) {
    super(`hyperliquid: ${message}`);
    this.name = "BadData";
  }
}

const n = (v: unknown): number => (typeof v === "string" || typeof v === "number" ? Number(v) : NaN);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const COIN = /^[A-Za-z0-9:@/._-]{1,24}$/;
/** 6 significant digits: what the cache keeps of a size or a price. */
const s6 = (x: number) => (x === 0 || !Number.isFinite(x) ? 0 : Number(x.toPrecision(6)));
const cents = (x: number) => Math.round(x * 100) / 100;

// ------------------------------------------------------------------------------------------------------------------
// The read: userFunding rows, paged, compacted into Books.

/**
 * One funding row: `time` as Hyperliquid sent it (paging), `t` the hour it starts, `k` the hours it covers (1, or the
 * samples of a day older rows are summed over), the signed size (a day's row: its average), the USDC paid to the
 * account (negative: it paid), and the open notional (|usdc / (rate x k)|), null when the rate was 0.
 */
export type FundingRow = { time: number; t: number; k: number; coin: string; szi: number; usdc: number; ntl: number | null };

/**
 * One userFunding answer -> its rows, oldest first as Hyperliquid sends them. `raw` is the answer's length (a full page
 * means more may follow); a malformed row is skipped and counted in `bad`; an answer that is not a list throws.
 */
export function parseFundingPage(answer: unknown): { rows: FundingRow[]; raw: number; bad: number } {
  if (!Array.isArray(answer)) throw new BadData("userFunding is not a list");
  const rows: FundingRow[] = [];
  let bad = 0;
  for (const r of answer) {
    const d = isObj(r) && isObj(r.delta) ? r.delta : null;
    if (!d || d.type !== "funding" || typeof d.coin !== "string" || !COIN.test(d.coin)) {
      bad++;
      continue;
    }
    const time = n((r as Record<string, unknown>).time);
    const szi = n(d.szi);
    const usdc = n(d.usdc);
    const rate = n(d.fundingRate);
    const k = d.nSamples === null || d.nSamples === undefined ? 1 : n(d.nSamples);
    if (![time, szi, usdc, rate].every(Number.isFinite) || !Number.isInteger(k) || k < 1 || k > 24 || time < 1.6e12) {
      bad++;
      continue;
    }
    const ntl = rate !== 0 ? Math.abs(usdc / (rate * k)) : null;
    rows.push({ time, t: Math.floor(time / HOUR_MS) * HOUR_MS, k, coin: d.coin, szi, usdc, ntl: ntl !== null && Number.isFinite(ntl) ? ntl : null });
  }
  return { rows, raw: answer.length, bad };
}

/**
 * The positions of a span of hours: per coin the signed size each hour (0: none), the funding paid to it and its
 * notional-hours (the ranking of what it held most); for all coins together the funding and the open notional by hour.
 */
export type Book = {
  /** The first hour (ms, on the hour) and the number of hours. */
  from: number;
  h: number;
  coins: Record<string, { s: number[]; f: number; x: number }>;
  fund: number[];
  gross: number[];
};

export function emptyBook(from: number, h: number): Book {
  return { from, h, coins: {}, fund: new Array(h).fill(0), gross: new Array(h).fill(0) };
}

/** Rows into a Book of [from, from + h hours): a row summed over k hours fills each of them; rows outside are left out. */
export function bookOf(rows: FundingRow[], from: number, h: number): Book {
  const b = emptyBook(from, h);
  for (const r of rows) {
    for (let j = 0; j < r.k; j++) {
      const i = (r.t - from) / HOUR_MS + j;
      if (i < 0 || i >= h || !Number.isInteger(i)) continue;
      let c = b.coins[r.coin];
      if (!c) b.coins[r.coin] = c = { s: new Array(h).fill(0), f: 0, x: 0 };
      c.s[i] = s6(r.szi);
      c.f += r.usdc / r.k;
      b.fund[i] += r.usdc / r.k;
      if (r.ntl !== null) {
        c.x += r.ntl;
        b.gross[i] += r.ntl;
      }
    }
  }
  return roundBook(b);
}

/** Amounts to cents, notional to whole dollars: a cached Book is no larger than it needs to be. */
export function roundBook(b: Book): Book {
  const coins: Book["coins"] = {};
  for (const [k, c] of Object.entries(b.coins)) coins[k] = { s: c.s, f: cents(c.f), x: Math.round(c.x) };
  return { ...b, coins, fund: b.fund.map(cents), gross: b.gross.map((x) => Math.round(x)) };
}

/** Books laid into one of [from, from + h hours) (a later book's hours replace an earlier one's for the same coin). */
export function mergeBooks(books: Book[], from: number, h: number): Book {
  const out = emptyBook(from, h);
  for (const b of books) {
    const off = (b.from - from) / HOUR_MS;
    if (!Number.isInteger(off)) throw new BadData("a book does not start on the hour");
    for (let i = 0; i < b.h; i++) {
      const j = off + i;
      if (j < 0 || j >= h) continue;
      out.fund[j] += b.fund[i];
      out.gross[j] += b.gross[i];
    }
    // a book that starts or ends outside the span adds its coins' funding and notional-hours by its share inside it
    const inside = Math.max(0, Math.min(b.h, h - off) - Math.max(0, -off)) / b.h;
    if (inside === 0) continue;
    for (const [coin, c] of Object.entries(b.coins)) {
      let o = out.coins[coin];
      if (!o) out.coins[coin] = o = { s: new Array(h).fill(0), f: 0, x: 0 };
      for (let i = 0; i < b.h; i++) {
        const j = off + i;
        if (j >= 0 && j < h && c.s[i] !== 0) o.s[j] = c.s[i];
      }
      o.f += c.f * inside;
      o.x += c.x * inside;
    }
  }
  return roundBook(out);
}

/** The `keep` coins held most (notional-hours); the others' hourly sizes are dropped (their funding and notional stay in the totals). */
export function trimBook(b: Book, keep = KEEP_COINS): Book {
  const top = new Set(rankCoins(b).slice(0, keep));
  const coins: Book["coins"] = {};
  for (const [k, c] of Object.entries(b.coins)) if (top.has(k)) coins[k] = c;
  return { ...b, coins };
}

/** Coins by notional-hours, most first (ties by name). */
export function rankCoins(b: Book): string[] {
  return Object.entries(b.coins)
    .sort((p, q) => q[1].x - p[1].x || (p[0] < q[0] ? -1 : 1))
    .map(([k]) => k);
}

/**
 * Paging one part, [start, end]: after the pages read so far, the next call's startTime, or done. A page short of
 * FUNDING_PAGE is the last one. A full page restarts at its last row's time (the rows of that millisecond are read
 * again, and dropped by time and coin, so a page boundary never loses an hour). After PART_PAGES full pages the part
 * stops, and `next` says where the following part starts (the rows at that exact time belong to it).
 */
export function nextFundingPage(pages: { n: number; last: number }[], start: number): { start: number } | { done: true; next: number | null } {
  if (!pages.length) return { start };
  const p = pages[pages.length - 1];
  if (p.n < FUNDING_PAGE) return { done: true, next: null };
  if (pages.length >= PART_PAGES) return { done: true, next: p.last };
  return { start: p.last };
}

/** One info call; `maxWeight` is the most it can weigh on Hyperliquid's limit (charged before, settled after). */
export type InfoCall = (body: Record<string, unknown>, maxWeight: number) => Promise<unknown>;

/**
 * One part: the funding rows of [start, end] in at most PART_PAGES pages, as a Book of [bookFrom, bookFrom + h hours).
 * `next`: where the following part starts when this one stopped at PART_PAGES full pages (the rows at exactly that time
 * are left to it), else null. A further page is read only while `canPage()` allows: without the weight for one the part
 * stops at the page it has, the same way (`next` is where the following part starts), so no page read is ever thrown
 * away and a later regeneration goes on from there. A full page inside one millisecond cannot be paged and throws.
 */
export async function readFundingPart(
  address: string,
  start: number,
  end: number,
  bookFrom: number,
  h: number,
  call: InfoCall,
  canPage: () => boolean = () => true,
): Promise<{ book: Book; next: number | null; pages: number }> {
  const pages: { n: number; last: number }[] = [];
  const rows: FundingRow[] = [];
  const seen = new Set<string>();
  let next: number | null = null;
  for (;;) {
    const step = nextFundingPage(pages, start);
    if ("done" in step) {
      next = step.next;
      break;
    }
    if (pages.length && !canPage()) {
      // no weight for a further page: stop after the full page read, as at PART_PAGES
      next = step.start;
      break;
    }
    const page = parseFundingPage(await call({ type: "userFunding", user: address, startTime: step.start, endTime: end }, fundingWeight(FUNDING_PAGE)));
    for (const r of page.rows) {
      const key = `${r.time}|${r.coin}`;
      if (seen.has(key) || r.time < start || r.time > end) continue;
      seen.add(key);
      rows.push(r);
    }
    const last = page.rows.length ? page.rows[page.rows.length - 1].time : step.start;
    if (page.raw >= FUNDING_PAGE && last <= step.start) throw new BadData(`userFunding ${address}: a full page inside one millisecond`);
    pages.push({ n: page.raw, last });
  }
  const kept = next === null ? rows : rows.filter((r) => r.time < (next as number));
  return { book: bookOf(kept, bookFrom, h), next, pages: pages.length };
}

/** Today's parts: the quarter-day starts from the day's start to `now` (the last one is the current, unfinished part). */
export function quarterStarts(dayStart: number, now: number): number[] {
  const out: number[] = [];
  for (let q = dayStart; q <= now && q < dayStart + DAY_MS; q += QUARTER_H * HOUR_MS) out.push(q);
  return out;
}

/** The UTC day start of a time. */
export const dayStartOf = (t: number) => Math.floor(t / DAY_MS) * DAY_MS;

/**
 * The final spans a busy account's history [from, day) is read in: whole blocks of BLOCK_DAYS days (aligned to the
 * epoch, so a block read once is the same block every day after), then the single days after the last whole block.
 * The first block may start before `from` (its earlier hours are left out when the books are laid together).
 */
export function historySpans(from: number, day: number): { start: number; h: number }[] {
  const block = BLOCK_DAYS * DAY_MS;
  const out: { start: number; h: number }[] = [];
  let at = Math.floor(from / block) * block;
  for (; at + block <= day; at += block) out.push({ start: at, h: BLOCK_DAYS * 24 });
  for (; at < day; at += DAY_MS) out.push({ start: at, h: 24 });
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// Prices: Hyperliquid's hourly candles, kept as closes on the hour grid.

/** A coin's hourly closes from `from` (the close of the hour that starts at from + i hours); null where no candle. */
export type HourCloses = { from: number; c: (number | null)[] };

/** Candles (parseCandles) -> closes on the hour grid of [from, from + h hours). */
export function hourCloses(candles: Candle[], from: number, h: number): HourCloses {
  const c: (number | null)[] = new Array(h).fill(null);
  for (const k of candles) {
    const i = (k[0] - from) / HOUR_MS;
    if (Number.isInteger(i) && i >= 0 && i < h) c[i] = s6(k[4]);
  }
  return { from, c };
}

// ------------------------------------------------------------------------------------------------------------------
// Render time: what the positions say about how the account made its PnL.

/** One position from open to flat (or to the window's edge): a "trade". */
export type Run = {
  coin: string;
  side: "long" | "short";
  /** First and last hour held (ms; `end` is the end of the last hour). */
  start: number;
  end: number;
  /** Largest notional held, USD (size x the hour's close). */
  peak: number;
  /** PnL from the price moves while held (size each hour x that hour's price change), USD. */
  pnl: number;
  /** The coin's price change over the run (last close / the close before the first hour - 1), or null. */
  move: number | null;
  /** Still held at the window's end, and held from its start (the run may be older). */
  open: boolean;
  fromStart: boolean;
};

/** A priced coin as a detail draws it: its PnL by side, its runs, and its price every LANE_STEP_H hours. */
export type CoinLane = {
  coin: string;
  pnl: number;
  long: number;
  short: number;
  peak: number;
  /**
   * The lane's price line: the close of the hour at view.from + i x LANE_STEP_H hours (null: no candle), 5 significant
   * digits.
   */
  px: (number | null)[];
  runs: { s: number; e: number; side: "long" | "short"; peak: number }[];
};

export type PositionsView = {
  from: number;
  to: number;
  /** The priced coins, largest PnL first (by absolute value: a big loss is part of how). */
  lanes: CoinLane[];
  /** PnL from the price moves over the priced coins, and its long and short parts. */
  pnl: number;
  long: number;
  short: number;
  /** Funding paid to the account over every coin (negative: it paid). */
  funding: number;
  /** The priced coins' share of the account's notional-hours (how much of what it held is priced). */
  pricedShare: number | null;
  /** Largest open notional over every coin, and its hour; null when it held nothing. */
  peak: number | null;
  peakAt: number | null;
  /** Runs over the priced coins: how many, how many made money, their median hold (ms). */
  trades: number;
  wins: number;
  holdMs: number | null;
  /** The biggest runs by PnL (BEST_RUNS). */
  best: Run[];
  /** Hours of the window the funding history covers (the read's own span). */
  hours: number;
};

/** The hour index of t on a book (floor). */
const hourIndex = (b: { from: number }, t: number) => Math.floor((t - b.from) / HOUR_MS);

/** The median (null with none). */
function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * The positions of a Book over the window [now - 30 days, now], priced with each coin's hourly closes (`prices`, by
 * coin; a coin without them is left out of the PnL and the lanes). An hour's PnL is the size held at its start times
 * the change from the close before it to its own close; an hour without both closes adds nothing.
 */
export function positionsView(book: Book, prices: Record<string, HourCloses>, now: number): PositionsView {
  const i0 = Math.max(0, hourIndex(book, now - POS_WINDOW_MS) + 1);
  const i1 = Math.min(book.h, hourIndex(book, now) + 1);
  const from = book.from + i0 * HOUR_MS;
  const ranked = rankCoins(book).filter((c) => prices[c]);
  const priced = ranked.slice(0, PRICED_COINS);
  let xAll = 0;
  for (const c of Object.values(book.coins)) xAll += c.x;
  let funding = 0;
  let peak = 0;
  let peakAt: number | null = null;
  for (let i = i0; i < i1; i++) {
    funding += book.fund[i];
    if (book.gross[i] > peak) {
      peak = book.gross[i];
      peakAt = book.from + i * HOUR_MS;
    }
  }
  const lanes: CoinLane[] = [];
  const runs: Run[] = [];
  let xPriced = 0;
  for (const coin of priced) {
    const c = book.coins[coin];
    const p = prices[coin];
    xPriced += c.x;
    const close = (i: number): number | null => {
      const j = (book.from - p.from) / HOUR_MS + i;
      return j >= 0 && j < p.c.length ? p.c[j] : null;
    };
    const lane: CoinLane = { coin, pnl: 0, long: 0, short: 0, peak: 0, px: [], runs: [] };
    let run: Run | null = null;
    const endRun = (i: number) => {
      if (!run) return;
      run.end = book.from + i * HOUR_MS;
      run.open = i >= i1;
      const a = close(hourIndex(book, run.start) - 1);
      const b = close(i - 1);
      run.move = a && b ? b / a - 1 : null;
      runs.push(run);
      lane.runs.push({ s: run.start, e: run.end, side: run.side, peak: Math.round(run.peak) });
      run = null;
    };
    for (let i = i0; i < i1; i++) {
      const sz = c.s[i];
      const side = sz > 0 ? "long" : sz < 0 ? "short" : null;
      if (run && side !== (run as Run).side) endRun(i);
      const pc = close(i);
      if (side && !run) run = { coin, side, start: book.from + i * HOUR_MS, end: 0, peak: 0, pnl: 0, move: null, open: false, fromStart: i === i0 };
      if (run && pc !== null) {
        const r = run as Run;
        r.peak = Math.max(r.peak, Math.abs(sz) * pc);
        const prev = close(i - 1);
        if (prev !== null) {
          const v = sz * (pc - prev);
          r.pnl += v;
          lane.pnl += v;
          lane[r.side] += v;
        }
      }
      if ((i - i0) % LANE_STEP_H === 0) lane.px.push(pc === null ? null : Number(pc.toPrecision(5)));
    }
    endRun(i1);
    lane.peak = Math.round(Math.max(0, ...lane.runs.map((r) => r.peak)));
    lanes.push(lane);
  }
  let long = 0;
  let short = 0;
  for (const l of lanes) {
    long += l.long;
    short += l.short;
  }
  const holds = runs.map((r) => r.end - r.start);
  lanes.sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl) || (a.coin < b.coin ? -1 : 1));
  const round = (l: CoinLane): CoinLane => ({ ...l, pnl: Math.round(l.pnl), long: Math.round(l.long), short: Math.round(l.short) });
  return {
    from,
    to: book.from + i1 * HOUR_MS,
    lanes: lanes.slice(0, LANES).map(round),
    pnl: Math.round(long + short),
    long: Math.round(long),
    short: Math.round(short),
    funding: Math.round(funding),
    pricedShare: xAll > 0 ? xPriced / xAll : null,
    peak: peakAt === null ? null : Math.round(peak),
    peakAt,
    trades: runs.length,
    wins: runs.filter((r) => r.pnl > 0).length,
    holdMs: median(holds),
    best: [...runs]
      .sort((a, b) => b.pnl - a.pnl || a.start - b.start)
      .slice(0, BEST_RUNS)
      .map((r) => ({ ...r, pnl: Math.round(r.pnl), peak: Math.round(r.peak), move: r.move === null ? null : Number(r.move.toFixed(5)) })),
    hours: Math.max(0, i1 - i0),
  };
}

/** The coins a positions read needs hourly candles for: the PRICED_COINS held most. */
export function coinsToPrice(book: Book): string[] {
  return rankCoins(book).slice(0, PRICED_COINS);
}

/**
 * The account value at (or just before) a time, from the portfolio's month line of account values; the first point
 * when t is before it; null with none.
 */
export function valueAt(points: [number, number][] | undefined, t: number): number | null {
  if (!points || !points.length) return null;
  let v = points[0][1];
  for (const [pt, pv] of points) {
    if (pt > t) break;
    v = pv;
  }
  return v > 0 ? v : null;
}

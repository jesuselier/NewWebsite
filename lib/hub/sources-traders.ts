import "server-only";
import { cached } from "./cached";
import { DAY_MS, parseCandles } from "./candles";
import {
  FUNDING_PAGE,
  HOUR_MS,
  POS_WINDOW_MS,
  QUARTER_H,
  bookOf,
  candleWeight,
  coinsToPrice,
  dayStartOf,
  fundingWeight,
  historySpans,
  hourCloses,
  mergeBooks,
  parseFundingPage,
  positionsView,
  quarterStarts,
  readFundingPart,
  trimBook,
  type Book,
  type HourCloses,
  type PositionsView,
} from "./positions";
import { RateLimited, hlInfo, sized } from "./sources";
import { HOW_MAX_AGE_MS, TOP_TRADERS_SHOWN, fillsWeight, nameSpot, parseSpotNames, readTraderHow, type InfoCall, type TraderHow } from "./topTraders";
import type { SourceResult, TopTrader } from "./types";

// How the top 10 made their 30-day PnL (BUILD-SPEC 7.3): read on the server, never by visitors' browsers, one
// unstable_cache entry per account (hub-trader-v1 + the address), each read once an hour:
//
//   call                 weight (Hyperliquid, per IP)   per account
//   portfolio            20                             1
//   userFillsByTime      20 + 1 per 20 fills (<= 120)   1 to 3 (FILL_PAGES_MAX; a busy account stops at 1)
//   subAccounts          20                             only when its own volume is under half the leaderboard's
//
// About 140 weight for a busy account, up to 400 for a quiet one that needs 3 pages; about 1,300 for the 10 measured on
// Dec 3, 2026. That is more than the page's other sources use in a minute (about 358 of the 1,200 limit), so the
// reads are spread: this server instance spends at most TRADER_WEIGHT_PER_MIN (400) a minute on them. An account
// starts only with 160 of it free (its portfolio, its first page, a sub-account list), a further page only with 120
// free (else its read stops there, capped); an account that cannot start keeps its last good entry (stale) and is
// read at a later regeneration. A cold cache fills in about 5 minutes; after that the entries expire a few minutes
// apart, so the hourly reads stay spread. Peak: about 358 + 400 = 758 a minute, 63% of the limit.
//
// Each entry stores aggregates only (about 2 KB: sums by coin and side, 3 trades, the PnL line), checked against the
// Data Cache's size limit by sized(). An entry that is stale when the ISR page regenerates is read again before the
// page renders (Next's unstable_cache blocks on a stale entry during static generation); when that read fails (a 429,
// a timeout, the minute's weight spent), Next serves the stale entry. An account with no entry and a failed read is
// left out (its cells read n/a). The page's maxDuration is 60 s: this loader's reads end within 10 s (BUDGET_MS).

const MIN = 60_000;
/** Hyperliquid weight this instance spends on trader reads in any 60 s. */
export const TRADER_WEIGHT_PER_MIN = 400;
/** Weight free needed to start an account (portfolio 20, first page 120, sub-accounts 20) and to read a further page. */
const START_WEIGHT = 160;
const PAGE_WEIGHT = fillsWeight(2000);
/** Reads in flight at once. */
const CONCURRENCY = 2;
/**
 * One getTraders call's time: no read starts after it and the ones in flight are aborted at it (the spot names too).
 * The weight lets about 3 accounts be read a minute, about 1 to 2 s each, so 10 s is room enough; with the whale read's
 * own 20 s it keeps the regeneration well inside the page's maxDuration (60 s).
 */
const BUDGET_MS = 10_000;

class BudgetSpent extends Error {
  constructor(what: string) {
    super(`${what}: trader read budget spent this minute`);
    this.name = "BudgetSpent";
  }
}

// The weight spent in the last minute by this instance (each call charged its most before it is sent, settled after).
const spent: { t: number; w: number }[] = [];
let limitedUntil = 0;
function used(now: number): number {
  while (spent.length && now - spent[0].t >= MIN) spent.shift();
  return spent.reduce((s, x) => s + x.w, 0);
}
const free = (now: number) => (now < limitedUntil ? 0 : TRADER_WEIGHT_PER_MIN - used(now));

/** Leaderboard month volume by address, set by getTraders before each read (it picks whether sub-accounts are read). */
const leaderboardVlm = new Map<string, number>();
/** The getTraders call in progress (its time budget), shared with the reads it starts. */
let deadline: AbortSignal | null = null;

const call: InfoCall = async (body, maxWeight) => {
  const slot = { t: Date.now(), w: maxWeight };
  spent.push(slot);
  try {
    const answer = await hlInfo(body, deadline ?? undefined);
    if (Array.isArray(answer)) {
      if (body.type === "userFillsByTime") slot.w = fillsWeight(answer.length);
      else if (body.type === "userFunding") slot.w = fundingWeight(answer.length);
      else if (body.type === "candleSnapshot") slot.w = candleWeight(answer.length);
    }
    return answer;
  } catch (error) {
    if (error instanceof RateLimited) limitedUntil = Date.now() + MIN; // no more trader reads this minute
    throw error;
  }
};

const traderCached = cached(
  async (address: string): Promise<TraderHow> => {
    const now = Date.now();
    if (deadline?.aborted) throw new BudgetSpent(`trader ${address} (time budget)`);
    if (free(now) < START_WEIGHT) throw new BudgetSpent(`trader ${address}`);
    const how = await readTraderHow(address, leaderboardVlm.get(address) ?? 0, now, call, () => free(Date.now()) >= PAGE_WEIGHT && !deadline?.aborted);
    return sized("trader", how);
  },
  ["hub-trader-v1"],
  { revalidate: 3600, tags: ["hub-traders"] },
);

// Spot pair names ("@142" is UBTC/USDC): spotMeta (weight 20) once a day, about 6 KB kept. Without it a spot coin keeps
// its id.
const spotNamesCached = cached(
  async (): Promise<Record<string, string>> => {
    if (free(Date.now()) < 20) throw new BudgetSpent("spot names");
    return sized("spot names", parseSpotNames(await call({ type: "spotMeta" }, 20)));
  },
  ["hub-hl-spot-names-v1"],
  { revalidate: 86_400, tags: ["hub-traders"] },
);

// ---------- Positions held over the 30 days (lib/hub/positions.ts: the "how" of the PnL). userFunding rows, compacted:
//
//   key                    what                                                      every
//   hub-trader-fund-v1     one part: <= 5 pages of userFunding (a past day, or a      once (past), hourly (the
//                          quarter of today), as a Book                               current quarter, by its key)
//   hub-trader-probe-v1    one page of the 30 days: a quiet account's Book, or busy    once a day
//   hub-hl-1h-v1           candleSnapshot 1h of a coin, 31 days (weight about 32)       hourly (by the hour it is
//                                                                                     read in, as the view is)
//
// Next's unstable_cache never reads an entry from inside another unstable_cache (a nested call always runs its
// function), so these are all called at the top level of the regeneration, and what is built from them stays in this
// instance's memory: the 30 days before today trimmed to the 12 coins held most (a day), and the PositionsView (an
// hour; a failed rebuild serves the last good one). The PositionsView is also stored by itself (hub-trader-view-v1,
// by the hour, read and written at the top level too), so a new instance starts from the last good views.
//
// A past part never changes, so a busy account's history is read once (about 3 pages a day for the busiest of the top
// 10 on Dec 3, 2026: 203 coins) and only its current quarter is read again each hour. Each page asks for 45 of the
// minute's trader weight first; a part that runs out of it stops at the pages it has and is cached as it is (the next
// part starts where it stopped), so no page read is thrown away and a cold history fills over a few regenerations. The
// probe (one page of the 30 days: quiet or busy) is cached apart. An account never read is left out (its cells read n/a).
const FUND_PAGE_WEIGHT = fundingWeight(FUNDING_PAGE);
const canFundPage = () => free(Date.now()) >= FUND_PAGE_WEIGHT && !deadline?.aborted;

const fundPartCached = cached(
  async (address: string, start: number, end: number, bookFrom: number, h: number, stamp: string) => {
    void stamp; // in the key only: "final", or the hour a current part was read in
    if (deadline?.aborted) throw new BudgetSpent(`funding ${address} (time budget)`);
    if (!canFundPage()) throw new BudgetSpent(`funding ${address}`);
    return sized("funding part", await readFundingPart(address, start, end, bookFrom, h, call, canFundPage));
  },
  ["hub-trader-fund-v1"],
  { revalidate: 40 * 86_400, tags: ["hub-traders"] },
);

/** The most parts one span is read in. */
const MAX_PARTS = 60;

/** A span's Book from its parts (the chain a busy span needs: each part starts where the last one stopped). */
async function spanBook(address: string, start: number, end: number, bookFrom: number, h: number, stamp: string): Promise<Book> {
  const books: Book[] = [];
  let at = start;
  // a part is at least one page (a part cut short by the minute's weight is one or two), so a busy 5-day block can
  // take many; the cap only stops a runaway chain
  for (let i = 0; i < MAX_PARTS; i++) {
    const p = await fundPartCached(address, at, end, bookFrom, h, stamp);
    books.push(p.book);
    if (p.next === null) return mergeBooks(books, bookFrom, h);
    at = p.next;
  }
  throw new Error(`funding ${address}: more than ${MAX_PARTS} parts in one span`);
}

const DAYS = POS_WINDOW_MS / DAY_MS;

// One page of the 30 days before `day`: a quiet account's whole history (its Book), or null for a busy one (read in
// day parts). Kept apart so a busy history that takes several regenerations asks for it once.
const probeCached = cached(
  async (address: string, day: number): Promise<{ quiet: Book | null }> => {
    const from = day - POS_WINDOW_MS;
    if (deadline?.aborted) throw new BudgetSpent(`probe ${address} (time budget)`);
    if (!canFundPage()) throw new BudgetSpent(`probe ${address}`);
    const probe = parseFundingPage(await call({ type: "userFunding", user: address, startTime: from, endTime: day - 1 }, FUND_PAGE_WEIGHT));
    return sized("trader probe", { quiet: probe.raw < FUNDING_PAGE ? trimBook(bookOf(probe.rows, from, DAYS * 24)) : null });
  },
  ["hub-trader-probe-v1"],
  { revalidate: 2 * 86_400, tags: ["hub-traders"] },
);

/** The 30 days before `day`, trimmed to the 12 coins held most, by account (this instance; the current day only). */
const historyKept = new Map<string, { day: number; book: Book }>();

async function history(address: string, day: number): Promise<Book> {
  const kept = historyKept.get(address);
  if (kept && kept.day === day) return kept.book;
  const from = day - POS_WINDOW_MS;
  // a quiet account's 30 days fit in one page
  let { quiet: book } = await probeCached(address, day);
  if (!book) {
    const spans: Book[] = [];
    for (const { start, h } of historySpans(from, day)) spans.push(await spanBook(address, start, start + h * HOUR_MS - 1, start, h, "final"));
    book = trimBook(mergeBooks(spans, from, DAYS * 24));
  }
  historyKept.set(address, { day, book });
  return book;
}

/** Today so far: its quarters (the finished ones final, the current one by the hour it is read in). */
async function todayBook(address: string, day: number, now: number): Promise<Book> {
  const books: Book[] = [];
  const hour = String(Math.floor(now / HOUR_MS));
  for (const q of quarterStarts(day, now)) {
    const qEnd = q + QUARTER_H * HOUR_MS;
    books.push(await spanBook(address, q, qEnd - 1, q, QUARTER_H, qEnd <= now ? "final" : hour));
  }
  return mergeBooks(books, day, 24);
}

const hourCandlesCached = cached(
  async (coin: string, hour: number): Promise<HourCloses> => {
    void hour; // in the key only: the hour the view is built in, so its last hour is priced too
    const now = Date.now();
    const from = Math.floor(now / HOUR_MS) * HOUR_MS - (DAYS + 1) * DAY_MS;
    if (deadline?.aborted) throw new BudgetSpent(`candles ${coin} (time budget)`);
    if (free(now) < candleWeight(800)) throw new BudgetSpent(`candles ${coin}`);
    const raw = await call({ type: "candleSnapshot", req: { coin, interval: "1h", startTime: from, endTime: now } }, candleWeight(800));
    return sized("hourly candles", hourCloses(parseCandles(raw), from, (DAYS + 1) * 24 + 2));
  },
  ["hub-hl-1h-v1"],
  { revalidate: 3600, tags: ["hub-traders"] },
);

/** One account's positions over the 30 days, priced: hourly, about 5 KB. */
export type TraderPositions = { readAt: number; view: PositionsView };

/** The last view built, by account (this instance): reused within its hour, served when a later build fails. */
const positionsKept = new Map<string, TraderPositions>();

// ---------- Built views, kept in the Data Cache too (hub-trader-view-v1 + the address + the hour it was built in), so
// a new server instance (a cold Vercel function, or a deploy) and the first regeneration of each hour serve the last
// good view instead of n/a while the hour's parts are read. A read never stores anything: the function stores only the
// view handed to it by storeView (viewsToStore) and throws otherwise, and unstable_cache keeps no entry when it throws.
class ViewMiss extends Error {
  constructor() {
    super("no stored view");
    this.name = "ViewMiss";
  }
}
const viewsToStore = new Map<string, TraderPositions>();
const viewCached = cached(
  async (address: string, hour: number): Promise<TraderPositions> => {
    const v = viewsToStore.get(`${address}:${hour}`);
    if (!v) throw new ViewMiss();
    return sized("trader view", v);
  },
  ["hub-trader-view-v1"],
  { revalidate: 86_400, tags: ["hub-traders"] },
);
/** The views of the hours a stored view is looked for in, newest first (HOW_MAX_AGE_MS: older reads are not shown). */
const VIEW_HOURS_BACK = Math.floor(HOW_MAX_AGE_MS / HOUR_MS);

async function storedView(address: string, hour: number): Promise<TraderPositions | null> {
  try {
    return await viewCached(address, hour);
  } catch {
    return null; // not stored (or the Data Cache did not answer)
  }
}

async function storeView(address: string, hour: number, v: TraderPositions): Promise<void> {
  const key = `${address}:${hour}`;
  viewsToStore.set(key, v);
  try {
    await viewCached(address, hour);
  } catch {
    // too big or the Data Cache did not answer: this instance's copy still serves
  } finally {
    viewsToStore.delete(key);
  }
}

async function positionsOf(address: string): Promise<TraderPositions> {
  const now = Date.now();
  const hour = Math.floor(now / HOUR_MS);
  let kept = positionsKept.get(address);
  if (kept && Math.floor(kept.readAt / HOUR_MS) === hour) return kept;
  // built this hour by another instance
  const stored = await storedView(address, hour);
  if (stored) {
    positionsKept.set(address, stored);
    return stored;
  }
  try {
    const day = dayStartOf(now);
    const hist = await history(address, day);
    const today = await todayBook(address, day, now);
    const book = mergeBooks([hist, today], day - POS_WINDOW_MS, (DAYS + 1) * 24);
    const prices: Record<string, HourCloses> = {};
    for (const coin of coinsToPrice(book)) prices[coin] = await hourCandlesCached(coin, hour);
    const built = { readAt: now, view: positionsView(book, prices, now) };
    positionsKept.set(address, built);
    await storeView(address, hour, built);
    return built;
  } catch (error) {
    // stale: its readAt dates the panel; this instance's last view, else the newest stored one of the hours before
    for (let h = hour - 1; !kept && h >= hour - VIEW_HOURS_BACK; h--) {
      const older = await storedView(address, h);
      if (older) {
        kept = older;
        positionsKept.set(address, older);
      }
    }
    if (kept) return kept;
    throw error;
  }
}

/** What the Top traders panel gets: each account's read, by lowercase address (an account never read is absent). */
export type TradersData = { hows: Record<string, TraderHow>; positions: Record<string, TraderPositions> };

/**
 * How the top 10 (`rows`, the leaderboard's order) made their PnL. asOf is the oldest account read. Never throws:
 * no account read at all is { ok: false } (the panel keeps its ranking and its cells read n/a). Local test switch:
 * HUB_FAIL=traders (ignored on Vercel).
 */
export async function getTraders(rows: TopTrader[]): Promise<SourceResult<TradersData>> {
  const source = "Hyperliquid";
  if (!process.env.VERCEL && (process.env.HUB_FAIL || "").split(",").map((s) => s.trim()).includes("traders")) {
    return { ok: false, source, reason: "unreachable" };
  }
  const top = rows.slice(0, TOP_TRADERS_SHOWN);
  for (const r of top) leaderboardVlm.set(r.address, r.vlm);
  // what this instance keeps is for the current 10 only
  for (const kept of [historyKept, positionsKept]) for (const a of kept.keys()) if (!top.some((r) => r.address === a)) kept.delete(a);
  const mine = AbortSignal.timeout(BUDGET_MS);
  deadline = mine;
  const hows: Record<string, TraderHow> = {};
  const positions: Record<string, TraderPositions> = {};
  const failed: string[] = [];
  let next = 0;
  const why = (error: unknown) => {
    const e = error as Error;
    return e && e.name === "BudgetSpent" ? (e.message.includes("time budget") ? "waits (time)" : "waits (weight)") : e && e.message;
  };
  async function worker() {
    while (next < top.length) {
      const address = top[next++].address;
      // what it held first (the "how"), then its portfolio and fills (the PnL line, the style read)
      try {
        positions[address] = await positionsOf(address);
      } catch (error) {
        failed.push(`${address.slice(0, 8)} positions ${why(error)}`);
      }
      try {
        hows[address] = await traderCached(address);
      } catch (error) {
        failed.push(`${address.slice(0, 8)} fills ${why(error)}`);
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    if (Object.values(hows).some((h) => h.stats.coins.some((c) => c.coin.startsWith("@")) || h.stats.best.some((b) => b.coin.startsWith("@")))) {
      try {
        const names = await spotNamesCached();
        for (const a of Object.keys(hows)) hows[a] = nameSpot(hows[a], names);
      } catch {
        // the ids stay (the name read is retried at the next regeneration)
      }
    }
  } finally {
    if (deadline === mine) deadline = null;
  }
  if (failed.length) console.warn(`[hub] traders: ${failed.length} of ${top.length * 2} reads not done: ${failed.join("; ")}`);
  const reads = [...Object.values(hows).map((h) => h.readAt), ...Object.values(positions).map((p) => p.readAt)];
  if (!reads.length) return { ok: false, source, reason: "unreachable" };
  return { ok: true, data: { hows, positions }, asOf: Math.min(...reads), source };
}

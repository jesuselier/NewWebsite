import "server-only";
import { after } from "next/server";
import { cached } from "./cached";
import { DAY_BUDGET_MS, DAY_RETRY_MS, DAY_WAIT_MS, archiveTurn, histRpc, sized } from "./sources";
import { BURNS_DAY_SEED } from "./burnsDaySeed";
import { COUNTER_START, DAY_BEFORE_KEYS, MIDNIGHT_TURNS, dayEntryOf, dayKeys, datesBetween, midnightGuess, midnightOf, midnightStep, nextDate, pastHeadStep, rowOfEntry, utcDate, type BurnsDayEntry, type BurnsDays, type DayRow } from "./burns";
import type { StorageSet } from "./burnsLive";
import { NET_NETUIDS } from "./supply";

// The burns page's UTC days (joinswarm.ai/burns, Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Burns
// page"): each UTC day's first block and the counters there, for the Burned by day chart, the rate window, Today, UTC,
// and the Alpha burned panel. One Data Cache entry per date, kept for good (a finalized block never changes):
//   hub-burns-day-v1   the day's first block (its time at or after 00:00 UTC, the block before it earlier), its hash,
//                      Number, Timestamp.Now, TotalTaoBurned, TaoBurnedThisBlock, both TotalIssuances, and AlphaBurned
//                      with NetworkRegisteredAt for netuids 0 to 160 (lib/hub/burns.ts dayKeys and dayEntryOf), and the
//                      block before it: Timestamp.Now, TotalTaoBurned and TotalIssuance, the day's starting counters
//                      (DAY_BEFORE_KEYS), about 3 KB
// The days up to the committed seed (lib/hub/burnsDaySeed.ts, scripts/build-burns-seed.mjs) are never looked up. A new
// day is found on the archive by lib/hub/burns.ts midnightGuess and midnightStep from the newest day this instance has
// (the seed's at first): each step one historical read of the guess and the block before it, at most MIDNIGHT_TURNS
// (a guess past the chain's head steps to the head, read in the same turn: pastHeadStep; a step past it, the day not
// made yet, fails),
// each in the archive queue the hub's day blocks use (sources.ts archiveTurn: one read at a time, NET_PASS_BLOCKS a
// minute, none for NET_PAUSE_MS after a -32004). Held back (Deferred) or failed, it throws inside the cached function,
// so nothing is cached, and that day is left out of the chart until a later render or ask reads it. The entries are
// looked up at render, outside any other cached function (the nested unstable_cache bypass, lib/hub/sources.ts), a
// render waits DAY_WAIT_MS at most and the reads go on in after().
//
// Read by the burns page (lib/hub/sources-burns.ts getBurnsDays) and GET /swarm/api/burns/days, which is why this module
// is not sources-burns.ts: the route neither loads the hub's day-block seed (sources-net.ts) nor the head entry.

/** This instance's days by date: the seed's, then each read or cache hit. */
const dayMemo = new Map<string, BurnsDayEntry>(BURNS_DAY_SEED.map((e) => [e.date, e]));
const dayReads = new Map<string, Promise<BurnsDayEntry | null>>();
const dayRetryAt = new Map<string, number>();

/** The newest point this instance knows before `midnight` (a day's first block, or the counter start). */
function knownBefore(midnight: number): { block: number; ts: number } {
  let best: { block: number; ts: number } = { block: COUNTER_START.block, ts: COUNTER_START.ts };
  for (const e of dayMemo.values()) if (e.ts < midnight && e.block > best.block) best = { block: e.block, ts: e.ts };
  return best;
}

/** One UTC day's first block and its read: the search, each step a turn in the archive queue. */
async function readBurnsDay(date: string): Promise<BurnsDayEntry> {
  const midnight = midnightOf(date);
  if (!(midnight > COUNTER_START.ts)) throw new Error(`burns day ${date}: before the counter`);
  let block = midnightGuess(midnight, knownBefore(midnight));
  /** the chain's head when a guess went past it: no step goes beyond it */
  let top = Infinity;
  for (let turn = 1; turn <= MIDNIGHT_TURNS; turn++) {
    const b = block;
    const step = await archiveTurn(`burns day ${date} (block ${b})`, async (): Promise<{ entry: BurnsDayEntry | null; head?: number; next: ReturnType<typeof midnightStep> }> => {
      const rpc = histRpc(DAY_BUDGET_MS);
      const [hashes] = (await rpc.batch([["chain_getBlockHash", [[b - 1, b]]]])) as [unknown];
      if (!Array.isArray(hashes) || hashes.length !== 2) throw new Error(`burns day ${date}: no hash for block ${b}`);
      if (hashes.some((h) => typeof h !== "string")) {
        // past the head: step back to it (Dec 18 review: a guess a few blocks late, a minute after midnight)
        const [header] = (await rpc.batch([["chain_getHeader", []]])) as [unknown];
        const head = pastHeadStep(b, header);
        if (head === null) throw new Error(`burns day ${date}: no hash for block ${b}`);
        return { entry: null, head, next: { found: false, next: head } };
      }
      const [before, at] = (await rpc.batch([
        ["state_queryStorageAt", [DAY_BEFORE_KEYS, hashes[0]]],
        ["state_queryStorageAt", [dayKeys(NET_NETUIDS), hashes[1]]],
      ])) as [StorageSet[], StorageSet[]];
      const entry = dayEntryOf(date, at?.[0] as StorageSet, before?.[0] as StorageSet, NET_NETUIDS, true);
      if (entry.block !== b) throw new Error(`burns day ${date}: read block ${entry.block} for ${b}`);
      return { entry, next: midnightStep(midnight, b, entry.tsBefore, entry.ts) };
    });
    if (step.head !== undefined) top = Math.min(top, step.head);
    const next = step.next;
    if (next.found) {
      if (step.entry) return sized("burnsday", step.entry);
      break;
    }
    block = next.next;
    if (block > top) throw new Error(`burns day ${date}: block ${block} not made yet (head ${top})`);
  }
  throw new Error(`burns day ${date}: the first block not found in ${MIDNIGHT_TURNS} reads`);
}

const burnsDayCached = cached(
  (date: string): Promise<BurnsDayEntry> => readBurnsDay(date),
  ["hub-burns-day-v1"],
  { revalidate: false, tags: ["hub-burns-day"] },
);

/** One date's entry: this instance's copy (the seed's included), else the Data Cache, else a read; null when not in. */
function burnsDay(date: string): Promise<BurnsDayEntry | null> {
  const hit = dayMemo.get(date);
  if (hit) return Promise.resolve(hit);
  const pending = dayReads.get(date);
  if (pending) return pending;
  const retry = dayRetryAt.get(date);
  if (retry !== undefined && Date.now() < retry) return Promise.resolve(null);
  dayRetryAt.delete(date);
  const p = burnsDayCached(date)
    .then(
      (e) => {
        dayMemo.set(date, e);
        return e;
      },
      (error) => {
        const e = error as Error;
        if (e?.name === "HistoricalBudget") console.warn(`[hub] burns day ${date}: the archive refused (-32004); new day reads pause`);
        else if (e?.name !== "Deferred") {
          dayRetryAt.set(date, Date.now() + DAY_RETRY_MS);
          console.warn(`[hub] burns day ${date} not read: ${e?.message}`);
        }
        return null;
      },
    )
    .finally(() => dayReads.delete(date));
  dayReads.set(date, p);
  return p;
}

/**
 * The days the page and the route hand out: every row (the counter start first), and the alpha of the newest date and
 * of the newest two dates in a row (the Alpha panel's full day, lib/hub/burns.ts newestAlphaDay): two dates, or three
 * when a day is missing between the newest and the pair before it.
 */
export function burnsDaysOf(entries: readonly BurnsDayEntry[]): BurnsDays {
  const sorted = [...entries].sort((a, b) => a.block - b.block);
  const rows: DayRow[] = [[utcDate(COUNTER_START.ts), COUNTER_START.block, COUNTER_START.ts, COUNTER_START.burned, COUNTER_START.issued]];
  for (const e of sorted) {
    const r = rowOfEntry(e);
    if (r && r[0] !== rows[0][0]) rows.push(r);
  }
  const withAlpha = sorted.filter((x) => x.alpha.length);
  const byDate = new Map(withAlpha.map((e) => [e.date, e]));
  const keep = withAlpha.slice(-1);
  for (let i = withAlpha.length - 1; i >= 0; i--) {
    const pair = byDate.get(nextDate(withAlpha[i].date));
    if (pair) {
      keep.push(withAlpha[i], pair);
      break;
    }
  }
  const alpha: BurnsDays["alpha"] = {};
  for (const e of keep.sort((a, b) => a.block - b.block)) alpha[e.date] = e.alpha;
  return { v: 1, rows, alpha };
}

/** GET /swarm/api/burns/days's CDN cache when its rows reach today's UTC date: an hour, and a day more stale while it asks again. */
export const DAYS_CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";
/** And when they do not yet (just after a UTC midnight, the new day's first block not read): 30 s, no stale answer. */
export const DAYS_CACHE_SHORT = "public, s-maxage=30";
/**
 * The route's Cache-Control for an answer at `now` (ms). Dec 18 review: an answer from a minute after midnight, without
 * the new day, was kept an hour, and every page open then asked again and got it, so Today, UTC waited an hour.
 */
export function daysCache(days: Pick<BurnsDays, "rows">, now: number): string {
  const newest = days.rows.length ? days.rows[days.rows.length - 1][0] : "";
  return newest >= utcDate(now) ? DAYS_CACHE : DAYS_CACHE_SHORT;
}

/**
 * Every UTC day from the counter's start to the date of `upTo` (ms) that is in or can be read within `waitMs` (the
 * reads one at a time, oldest first, so each starts from the day before it), the rest after the response. Never throws.
 */
export async function getBurnsDays(upTo: number, waitMs: number = DAY_WAIT_MS): Promise<BurnsDays> {
  try {
    const dates = datesBetween(utcDate(COUNTER_START.ts), utcDate(upTo)).filter((d) => midnightOf(d) <= upTo);
    const all = (async () => {
      for (const d of dates) await burnsDay(d);
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<"late">((r) => {
      timer = setTimeout(() => r("late"), waitMs);
    });
    const done = await Promise.race([all.then(() => "done" as const), late]);
    clearTimeout(timer);
    if (done === "late") {
      try {
        after(() => all);
      } catch {
        // outside a request (a script): the reads finish on their own
      }
    }
    return burnsDaysOf(dates.map((d) => dayMemo.get(d)).filter((e): e is BurnsDayEntry => !!e));
  } catch (error) {
    console.error(`[hub] burns days: ${(error as Error)?.message}`);
    return burnsDaysOf([...dayMemo.values()]);
  }
}

/** Every UTC day up to the date of `upTo` has its row. */
export function daysWhole(days: Pick<BurnsDays, "rows">, upTo: number): boolean {
  const has = new Set(days.rows.map((r) => r[0]));
  return datesBetween(utcDate(COUNTER_START.ts), utcDate(upTo)).every((d) => midnightOf(d) > upTo || has.has(d));
}
const soonCached = cached(async (): Promise<number> => Date.now(), ["hub-burns-soon-v1"], { revalidate: 600, tags: ["hub-burns-soon"] });
/**
 * The days for the page, which is kept for a day. Drawn while one was still being read, it is made again in ten minutes:
 * a page lives no longer than the shortest entry it read (Jan 1, 2027: the HTML said "Since Dec 28" for a day, where
 * it should have said what burned that day; the browser put it right a second later).
 */
export async function getBurnsDaysForPage(upTo: number): Promise<BurnsDays> {
  const days = await getBurnsDays(upTo);
  if (!daysWhole(days, upTo)) await soonCached().catch(() => 0);
  return days;
}

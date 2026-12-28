import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { cached } from "./cached";
import { blockHashes, readBlockRaw, readHead } from "./bittensorReader";
import { buildBlockPrices } from "./bittensorRecent";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, latestBuilder, limitedPost, sized } from "./sources";
import type { SubnetRecent } from "./bittensorRecent";
import type { BittensorData } from "./types";
import { TREND_HOUR, TREND_KEEP_MS, TREND_SPANS, fillGaps, hourBlocks, packHour, trendOrder, trendPlan, unpackHour, type TrendHour, type TrendPlan, type TrendReading } from "./trending";

// Trending's readings (Dec 21, 2026, lib/hub/trending.ts): every subnet's price about every 10 minutes over the last 28
// hours and the hour still filling.
//
//   hub-bt-prices-hour-v1   one whole hour's 6 readings, kept for good (finalized blocks never change), about 7.5 KB
//   hub-bt-prices-block-v1  one reading, for two days: the hour still filling and the ones before it that are not whole
//
// By the hour, not by the block, for Vercel's Hobby quotas: a page render on a cold instance looks up 28 entries (about
// 120,000 of the 1,000,000 reads a month, not 730,000) and writes one an hour. The newest blocks are kept one by one as
// well (Dec 28, 2026), at most 6 more lookups and 6 writes an hour: the public nodes forget a block's state after 256
// blocks now, about 50 minutes, so whoever sees a block has to keep it for the server that comes later. Before, an hour
// nobody finished in time was lost, and the moves in it with it.
//
// Only the public nodes are asked, never the archive, whose tight budget the screener, Stake flow and the burns page
// need: the public node answers every recent block, and one in five a day back (Dec 28, 2026; it was 93 in 100 on the
// 21st). An instance asks for an old block once. A block nobody answered is a gap, which the candles' hours fill where they
// have one (fillGaps) and the rule reads across (trendMoves). At most PASS_READS new blocks a render, which waits WAIT_MS
// at most; the rest go on after it. The build's prerender sees no Data Cache (HUB-NOTES, Dec 16, 2026), so it reads a
// pass of its own: trendOrder puts the last hour, then one block an hour over the whole day, first.

/** Two POSTs start at least this far apart, at most PARALLEL at once. */
const GAP_MS = 300;
const PARALLEL = 4;
const PASS_READS = 80;
const WAIT_MS = 15_000;
const BUDGET_MS = 40_000;
/** Data Cache lookups in flight at once. */
const LOOKUPS = 8;
/** An hour with at least this many of its 6 readings is kept, once the others have been asked for. */
const HOUR_MIN = 4;
/** Blocks the public nodes still hold the state of, with room. */
const PUBLIC_REACH = 235;
/** Blocks kept one by one: an hour is whole, or lost, by then. */
const RECENT = 3 * TREND_HOUR;

const trendPost = limitedPost(PARALLEL, GAP_MS);

// this instance's readings (only the current plan's), the blocks it asked for in vain, and the hours in the Data Cache
const memo = new Map<number, TrendReading>();
const missed = new Set<number>();
const kept = new Set<number>();

/** The hour is not whole yet: thrown inside the cached function, so nothing is cached. */
class NotYet extends Error {
  constructor(hour: number) {
    super(`bt trend: the hour from block ${hour} is not read yet`);
    this.name = "NotYet";
  }
}

const hourCached = cached(
  // a cache miss: this instance's own readings of the hour, once it has asked for all of them; no read of its own
  async (hour: number): Promise<TrendHour> => {
    const blocks = hourBlocks(hour);
    const got = blocks.map((b) => memo.get(b) ?? null);
    if (!blocks.every((b) => memo.has(b) || missed.has(b)) || got.filter(Boolean).length < HOUR_MIN) throw new NotYet(hour);
    return sized("bttrend", packHour(got));
  },
  ["hub-bt-prices-hour-v1"],
  { revalidate: false, tags: ["hub-bt-prices-hour"] },
);

const blockCached = cached(
  // as the hour's: a miss hands over what this instance has read, and reads nothing itself
  async (block: number): Promise<TrendReading> => {
    const got = memo.get(block);
    if (!got) throw new NotYet(block);
    return sized("bttrendone", got);
  },
  ["hub-bt-prices-block-v1"],
  { revalidate: 172_800, tags: ["hub-bt-prices-hour"] },
);

/** Looks a block up, or keeps it once this instance has read it. */
async function blockIn(block: number): Promise<void> {
  try {
    memo.set(block, await blockCached(block));
  } catch (error) {
    if ((error as Error)?.name !== "NotYet") console.warn(`[hub] bt trend: ${(error as Error)?.message}`);
  }
}

const hourOf = (block: number): number => Math.floor(block / TREND_HOUR) * TREND_HOUR;
const asked = (hour: number): boolean => hourBlocks(hour).every((b) => memo.has(b) || missed.has(b));

/** Looks an hour up, or keeps it once this instance has read it. */
async function hourIn(hour: number): Promise<void> {
  if (kept.has(hour)) return;
  try {
    for (const r of unpackHour(hour, await hourCached(hour))) memo.set(r.block, r);
    kept.add(hour);
  } catch (error) {
    if ((error as Error)?.name !== "NotYet") console.warn(`[hub] bt trend: ${(error as Error)?.message}`);
  }
}

async function pool<T>(items: T[], size: number, job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await job(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
}

async function readBlocks(blocks: number[], newest: number): Promise<void> {
  const deadline = Date.now() + BUDGET_MS;
  const client = () => createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], post: trendPost, gapMs: 0, deadline, callTimeoutMs: 10_000 });
  const rpc = client();
  const known = latestBuilder();
  const b = known ? known : await readHead(rpc).then((tip) => builderFor(rpc, tip.specVersion, tip.hash));
  const hashes = await blockHashes(rpc, blocks);
  const hash = new Map(blocks.map((block, i) => [block, hashes[i]]));
  let failed = 0;
  await pool(blocks, PARALLEL, async (block) => {
    if (Date.now() > deadline) return;
    // a second try can reach another of the nodes behind the address, one that still has the block's state
    const one = async () => {
      const raw = await readBlockRaw(client(), b, block, hash.get(block));
      return buildBlockPrices(block, raw.ts, raw.prices);
    };
    try {
      memo.set(block, await one().catch(one));
      if (newest - block < RECENT) await blockIn(block);
    } catch {
      missed.add(block);
      failed++;
    }
    if (asked(hourOf(block))) await hourIn(hourOf(block));
  });
  if (failed) console.warn(`[hub] bt trend: ${failed} of ${blocks.length} blocks not read`);
}

async function fill(plan: TrendPlan): Promise<void> {
  const order = trendOrder(plan);
  const want = new Set(order);
  for (const b of memo.keys()) if (!want.has(b)) memo.delete(b);
  for (const h of kept) if (!want.has(h)) kept.delete(h);
  await pool(plan.hours, LOOKUPS, hourIn);
  const newest = Math.max(...order);
  // a gap in a kept hour stays a gap, and so does an old block asked for in vain; a recent one is asked for again
  for (const b of missed) if (!want.has(b) || newest - b < PUBLIC_REACH) missed.delete(b);
  const gaps = () => order.filter((b) => !memo.has(b) && !missed.has(b) && !kept.has(hourOf(b)));
  // what another server has read
  await pool(gaps().filter((b) => newest - b < RECENT), LOOKUPS, blockIn);
  await pool(plan.hours.filter((h) => !kept.has(h) && asked(h)), LOOKUPS, hourIn);
  const todo = gaps().slice(0, PASS_READS);
  if (todo.length) await readBlocks(todo, newest).catch((error) => console.warn(`[hub] bt trend: ${(error as Error)?.message}`));
}

let filling: Promise<void> | null = null;

/**
 * The readings Trending has for a snapshot at `head` (null: no snapshot, none): the cached ones and those read within
 * WAIT_MS, in no order. Never throws; one read per page render, and one at a time on an instance.
 */
export const getTrendReadings = cache(async (head: number | null): Promise<TrendReading[]> => {
  const plan = head === null ? null : trendPlan(head);
  if (!plan) return [];
  const job = (filling ??= fill(plan).finally(() => {
    filling = null;
  }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = await Promise.race([
    job.then(() => false),
    new Promise<boolean>((r) => {
      timer = setTimeout(() => r(true), WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  if (late) {
    try {
      after(() => job);
    } catch {
      // outside a request (a script): the reads finish on their own
    }
  }
  return trendOrder(plan).flatMap((b) => memo.get(b) ?? []);
});

/** Every reading a move is told from: the grid's, the screener's own archive read (its head and its 1H and 4H anchors, so
 * Trending agrees with those columns), the snapshot's, and the candles' hours (`book`; null: not read) where those leave a gap. */
export async function trendReadings(snap: { data: BittensorData; asOf: number }, recent: SubnetRecent | null, book: { readings: (from: number) => { ts: number; prices: TrendReading["prices"] }[] } | null): Promise<TrendReading[]> {
  const { subnets, network } = snap.data;
  const own: TrendReading[] = [
    ...(await getTrendReadings(network.block)),
    ...(recent ? recent.anchors.flatMap((a) => (a.prices && a.key !== "d1" ? [{ block: a.block, ts: a.ts, prices: a.prices }] : [])) : []),
    ...(recent ? [{ block: recent.head, ts: recent.headTs, prices: recent.prices }] : []),
    { block: network.block, ts: snap.asOf, prices: subnets.flatMap((s) => (s.priceTao !== null && s.priceTao > 0 ? [[s.netuid, s.priceTao] as [number, number]] : [])) },
  ];
  return book ? fillGaps(own, book.readings(snap.asOf - TREND_KEEP_MS - Math.max(...TREND_SPANS.map((s) => s.ms))), network.block, snap.asOf) : own;
}

import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { cached } from "./cached";
import { blockHashes, readBlockRaw, readHead } from "./bittensorReader";
import { buildBlockPrices } from "./bittensorRecent";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, latestBuilder, limitedPost, sized } from "./sources";
import type { SubnetRecent } from "./bittensorRecent";
import type { BittensorData } from "./types";
import { TREND_HOUR, hourBlocks, packHour, trendOrder, trendPlan, unpackHour, type TrendHour, type TrendPlan, type TrendReading } from "./trending";

// Trending's readings (Dec 21, 2026, lib/hub/trending.ts): every subnet's price about every 10 minutes over the last 28
// hours and the hour still filling.
//
//   hub-bt-prices-hour-v1   one whole hour's 6 readings, kept for good (finalized blocks never change), about 7.5 KB
//
// By the hour, not by the block, for Vercel's Hobby quotas: a page render on a cold instance looks up 28 entries (about
// 120,000 of the 1,000,000 reads a month, not 730,000) and writes one an hour. The hour still filling is not cached: at
// most 5 blocks, read again by an instance that does not have them.
//
// Only the public nodes are asked, never the archive, whose tight budget the screener, Stake flow and the burns page
// need: the public node answered every recent block, and 93 in 100 a day back (Dec 21, 2026; some of the nodes behind
// its address drop old state). A block nobody answered is a gap, which the rule reads across (trendMoves). At most
// PASS_READS new blocks a render, which waits WAIT_MS at most; the rest go on after it. The build's prerender sees no
// Data Cache (HUB-NOTES, Dec 16, 2026), so it reads a pass of its own: trendOrder puts the last hour, then one block an
// hour over the whole day, first.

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

async function readBlocks(blocks: number[]): Promise<void> {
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
    } catch {
      missed.add(block);
      failed++;
    }
    const hour = Math.floor(block / TREND_HOUR) * TREND_HOUR;
    if (hourBlocks(hour).every((x) => memo.has(x) || missed.has(x))) await hourIn(hour);
  });
  if (failed) console.warn(`[hub] bt trend: ${failed} of ${blocks.length} blocks not read`);
}

async function fill(plan: TrendPlan): Promise<void> {
  const order = trendOrder(plan);
  const want = new Set(order);
  for (const b of memo.keys()) if (!want.has(b)) memo.delete(b);
  for (const h of kept) if (!want.has(h)) kept.delete(h);
  await pool(plan.hours, LOOKUPS, hourIn);
  // a gap in a kept hour stays a gap; any other missing block is asked for (again)
  missed.clear();
  const todo = order.filter((b) => !memo.has(b) && !kept.has(Math.floor(b / TREND_HOUR) * TREND_HOUR)).slice(0, PASS_READS);
  if (todo.length) await readBlocks(todo).catch((error) => console.warn(`[hub] bt trend: ${(error as Error)?.message}`));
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
 * Trending agrees with those columns) and the snapshot's. */
export async function trendReadings(snap: { data: BittensorData; asOf: number }, recent: SubnetRecent | null): Promise<TrendReading[]> {
  const { subnets, network } = snap.data;
  return [
    ...(await getTrendReadings(network.block)),
    ...(recent ? recent.anchors.flatMap((a) => (a.prices && a.key !== "d1" ? [{ block: a.block, ts: a.ts, prices: a.prices }] : [])) : []),
    ...(recent ? [{ block: recent.head, ts: recent.headTs, prices: recent.prices }] : []),
    { block: network.block, ts: snap.asOf, prices: subnets.flatMap((s) => (s.priceTao !== null && s.priceTao > 0 ? [[s.netuid, s.priceTao] as [number, number]] : [])) },
  ];
}

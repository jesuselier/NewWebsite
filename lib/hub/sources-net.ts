import "server-only";
import { after } from "next/server";
import { cache } from "react";
import { readHead, readNetAt } from "./bittensorReader";
import { cached } from "./cached";
import { DAY_BUDGET_MS, DAY_RETRY_MS, DAY_WAIT_MS, archiveTurn, builderFor, histRpc, latestBuilder, settle, sized } from "./sources";
// the archive queue lives in sources.ts (Dec 17, 2026), so the burns page's day reads (sources-burns-days.ts) share it
// without loading this module or its seed; this module hands it on for the page's loaders
export { archiveTurn };
import { NET_MARGIN, NET_NETUIDS, NET_PASS_BLOCKS, NET_PAUSE_MS, dayBlocksAfter, fallbackBlocks, netDayOf, netLookupOrder, netPlan, netReadOf, parseNetDaySeed, type BtNet, type NetDay } from "./supply";
import type { SourceResult } from "./types";

// Supply and Stake flow's day-block loader (getBtNet), moved out of lib/hub/sources.ts in the fix round (Dec 16, 2026)
// so that only the hub page imports it: the API routes that use lib/hub/sources.ts (live, logo, subnet history) neither
// load the committed seed (lib/hub/netDaySeed.ts, a dynamic import below) nor carry it in their file trace. It shares
// sources.ts's archive limiter (histRpc), chain reader, settle() and day-block budgets; the cache keys are unchanged.

const MIN = 60_000;

// ---------- Supply and Stake flow's day blocks (Dec 14, 2026, chain track B3 and B6; lib/hub/supply.ts): one entry per
// block, read once from the archive node and kept for good (a finalized block never changes), about 8.2 KB with the
// per-subnet counters (from FLOW_FROM_BLOCK) and about 300 B without:
//   hub-bt-net-day-v1  Timestamp.Now, TotalIssuance, TotalStake, SubnetTAO[0], BetaIndexSnapshot and the runtime version,
//                      plus SubnetTaoFlow, SubnetProtocolFlow, SubnetTAO and NetworkRegisteredAt for netuids 0 to 160:
//                      2 POSTs (the hash, then one state_queryStorageAt of about 650 keys, one historical block)
// The blocks (supply.ts netPlan, from the snapshot's block): the 30D anchor's day blocks (the hub's day-block
// convention), Stake flow's 30 and 90 day pairs, every multiple of 216,000 since Sep 2023, and one step block: about
// 130 when cold, then one new a day. The archive's historical-work budget is per client and shared by every archive
// read of this instance (probe P2: a -32004 refusal after about 21 blocks in a burst, then about 6 blocks a minute),
// so new blocks are read one at a time, at most 6 in any minute, and none for 15 minutes after this instance last saw
// a -32004 from any archive read (lib/hub/chain.ts historicalBudgetAt; supply.ts takeNetRead, NET_PASS_BLOCKS,
// NET_PASS_MS, NET_PAUSE_MS): the screener keeps priority. A block held back that way throws inside its cached function
// (Deferred), so it is never cached and is asked again on a later render; a block that fails (a missing TotalIssuance
// or block time, a node that does not answer) is a gap, asked again after DAY_RETRY_MS. The entries are looked up at
// render, outside any other cached function (the nested unstable_cache bypass, lib/hub/sources.ts), a render waits DAY_WAIT_MS at
// most and the reads go on in after(). A cold fill takes about 25 minutes of renders; until then the page gets the
// plan and the entries in so far (none at first), and the panels show what they can.
//
// Dec 16, 2026 (Jesus: "Stake flow is broken. No data"; design-lab/landing/HUB-NOTES.md, "Stake flow 30D and 90D after
// deploys"): the build's prerender never sees the Data Cache (Vercel's docs: it "is not updated at build time"), so it
// read its own NET_PASS_BLOCKS day blocks, shipped "6 of 91" and dark 30D and 90D, and Vercel served that page until the
// first regeneration 10 minutes or more after each deploy. The day blocks that never change are now a committed seed
// (lib/hub/netDaySeed.ts, scripts/build-netday-seed.mjs: the archive's own entries, with each block's hash), looked up
// before the Data Cache: the build, and every cold instance, has every seeded block without a lookup or a read, and
// reads only the day blocks newer than the seed (one a day), the oldest of them first so the windows a day or more
// earlier are whole while the newest wait (supply.ts netLookupOrder, latestFlowWindow, NET_FALLBACK_DAYS). The seed is
// loaded with a dynamic import on getBtNet's first call, so it is a server chunk of its own, and this module is the
// page's alone: the API routes (live, logo, subnet history) neither load the seed nor ship it (fix round, Dec 16, 2026).
//   hub-bt-net-day-v2 (Dec 16, 2026): from SHORTS_FROM_BLOCK on an entry also holds the Lending books
// (bittensorReader.ts NET_LENDING_ITEMS, in the same state_queryStorageAt: still one historical block), so a day pair
// counts a shorted subnet by the 1D and 7D rule (supply.ts dayPair). Only those blocks moved to the new key: the
// entries before shorting are unchanged and stay under v1, never read again.
/** Cache lookups in flight at once in a render (the reads themselves go one at a time). */
const NET_LOOKUPS = 8;

/**
 * One day block from the archive (a cache miss only): one read at a time, each taking a place in the pass, or held
 * back (sources.ts archiveTurn, shared with the burns page's UTC days).
 */
function readNetDay(block: number): Promise<NetDay> {
  // held back (Deferred) or failed: thrown, so never cached
  return archiveTurn(`bt net: block ${block}`, async (): Promise<NetDay> => {
    const rpc = histRpc(DAY_BUDGET_MS);
    const known = latestBuilder();
    const b = known ? known : await readHead(rpc).then((tip) => builderFor(rpc, tip.specVersion, tip.hash));
    // readNetAt throws when the hash, the time or TotalIssuance is missing (or, with the books asked, a Lending item),
    // and netDayOf when the entry does not check, so nothing partial is ever cached
    const how = netReadOf(block);
    const raw = await readNetAt(rpc, b, block, how.subnets ? NET_NETUIDS : null, { lending: how.lending });
    return sized("btnet", netDayOf(raw));
  });
}

const btNetDayCached = cached(
  // the day blocks before SHORTS_FROM_BLOCK (no Lending books: none existed)
  (block: number): Promise<NetDay> => readNetDay(block),
  ["hub-bt-net-day-v1"],
  { revalidate: false, tags: ["hub-bt-net-day"] },
);

const btNetDayV2Cached = cached(
  // the day blocks from SHORTS_FROM_BLOCK on, with the Lending books (a v1 entry of such a block has none: never used)
  (block: number): Promise<NetDay> => readNetDay(block),
  ["hub-bt-net-day-v2"],
  { revalidate: false, tags: ["hub-bt-net-day"] },
);

// The entries this instance has (a page render needs up to about 130 and they never change), reads in flight, and
// when a block that failed may be asked again.
const netMemo = new Map<number, NetDay>();
const netReads = new Map<number, Promise<NetDay | null>>();
const netRetryAt = new Map<number, number>();

/**
 * The committed seed's entries by block (lib/hub/netDaySeed.ts), parsed and checked once per instance (an entry that
 * does not check is read instead), and the seed's head. Loaded on getBtNet's first call with a dynamic import, a chunk
 * of its own that only the hub page's trace holds; until then, and if it cannot load, empty (every block then comes
 * from the Data Cache or a read, as before the seed).
 */
let seedMemo: Map<number, NetDay> = new Map();
let seedHead = 0;
let seedLoad: Promise<void> | null = null;
function loadSeed(): Promise<void> {
  seedLoad ??= import("./netDaySeed").then(
    ({ NET_DAY_SEED, NET_DAY_SEED_META }) => {
      const { days, dropped } = parseNetDaySeed(NET_DAY_SEED);
      if (dropped) console.warn(`[hub] btnet: ${dropped} of ${NET_DAY_SEED.length} seeded day blocks do not check; they are read from the archive`);
      seedMemo = new Map(days.map((d) => [d.block, d]));
      seedHead = NET_DAY_SEED_META.head;
    },
    (error) => console.error(`[hub] btnet: the day-block seed did not load (${(error as Error)?.message}); every day block comes from the Data Cache or the archive`),
  );
  return seedLoad;
}

/** The two cache entries a day block may live in (supply.ts netReadOf decides which, by the block alone). */
const NET_DAY_CACHED = { v1: btNetDayCached, v2: btNetDayV2Cached } as const;

/** One block's entry: this instance's copy, else the seed, else the Data Cache, else a read; null when it is not in (yet). */
function netBlock(block: number): Promise<NetDay | null> {
  const hit = netMemo.get(block) ?? seedMemo.get(block);
  if (hit) {
    netMemo.set(block, hit);
    return Promise.resolve(hit);
  }
  const pending = netReads.get(block);
  if (pending) return pending;
  if (netRetryAt.has(block)) return Promise.resolve(null);
  const p = NET_DAY_CACHED[netReadOf(block).key](block)
    .then(
      (d) => {
        netMemo.set(block, d);
        return d;
      },
      (error) => {
        const e = error as Error;
        if (e?.name === "HistoricalBudget") console.warn(`[hub] btnet: the archive refused block ${block} (-32004); new day-block reads pause ${NET_PAUSE_MS / MIN} min`);
        else if (e?.name !== "Deferred") {
          netRetryAt.set(block, Date.now() + DAY_RETRY_MS);
          console.warn(`[hub] btnet: block ${block} not read: ${e?.message}`);
        }
        return null;
      },
    )
    .finally(() => netReads.delete(block));
  netReads.set(block, p);
  return p;
}

/**
 * The entries of `order` that are in, or can be read within `waitMs`: the cache lookups NET_LOOKUPS at a time in the
 * plan's order (so the new reads, one at a time, go to the first blocks missing), the rest after the response.
 */
async function loadNet(order: number[], waitMs: number): Promise<NetDay[]> {
  const now = Date.now();
  for (const [b, at] of netRetryAt) if (now >= at) netRetryAt.delete(b);
  const got = new Map<number, NetDay>();
  let next = 0;
  async function worker() {
    while (next < order.length) {
      const block = order[next++];
      const d = await netBlock(block);
      if (d) got.set(block, d);
    }
  }
  const all = Promise.all(Array.from({ length: NET_LOOKUPS }, worker));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((r) => {
    timer = setTimeout(() => r("late"), waitMs);
  });
  const done = await Promise.race([all, late]);
  clearTimeout(timer);
  if (done === "late") {
    try {
      after(() => all);
    } catch {
      // outside a request (a script): the reads finish on their own
    }
  }
  return [...got.values()].sort((a, b) => a.block - b.block);
}

let seedWarnedFor = 0;

/**
 * The plan's blocks in the order to look them up (supply.ts netLookupOrder: the day blocks newer than the seed first,
 * oldest first). Logs an error, once per newest block, when there are more of them than one pass reads: a build now
 * ships 30D and 90D some days old (or, past NET_FALLBACK_DAYS, off) until the first regeneration; the seed wants
 * refreshing (scripts/build-netday-seed.mjs, then npm test).
 */
function netOrder(order: number[]): number[] {
  const { order: out, newest, behind } = netLookupOrder(order, seedMemo);
  const top = Math.max(...order);
  if (behind > NET_PASS_BLOCKS && seedWarnedFor !== top) {
    seedWarnedFor = top;
    console.error(`[hub] btnet: the day-block seed (head ${seedHead}) ends at block ${newest}, ${behind} day blocks behind the plan, more than one pass reads (${NET_PASS_BLOCKS}): refresh it with node scripts/build-netday-seed.mjs`);
  }
  return out;
}

/**
 * The hub's day-block entries between two blocks (Dec 17, 2026: the burns page's Pool tax by subnet,
 * lib/hub/sources-burns.ts): the day blocks after `from` up to `to` less NET_MARGIN that the hub's own plan at `to`
 * holds, through getBtNet's path (the seed, this instance's copy, hub-bt-net-day-v1 and v2, a read in the shared
 * archive queue), waiting DAY_WAIT_MS at most and the rest in after(). Only blocks of the hub's plan, so never a read
 * the hub would not make; a block not in yet makes its two spans one (lib/hub/poolBurn.ts burnSince).
 */
export async function netDaysBetween(from: number, to: number): Promise<NetDay[]> {
  if (!(to > from)) return [];
  const plan = new Set(netPlan(to).order);
  const want = dayBlocksAfter(from, to - NET_MARGIN).filter((b) => plan.has(b));
  if (!want.length) return [];
  await loadSeed();
  return loadNet(netOrder(want), DAY_WAIT_MS);
}

/**
 * Supply and Stake flow's day blocks for the snapshot block `head` (null: no snapshot, this instance's last good answer
 * if any): the plan and every entry of it filled so far, none on a cold cache (the panels then show the plan's counts,
 * never a check that did not run). asOf is the newest entry's block time (a new day block a day), 0 with none.
 */
export const getBtNet = cache(
  (head: number | null): Promise<SourceResult<BtNet>> =>
    settle(
      "btnet",
      "Bittensor archive node",
      async () => {
        if (head === null || !(head > 0)) throw new Error("bt net: no snapshot block to count back from");
        const plan = netPlan(head);
        await loadSeed();
        const days = await loadNet(netOrder(plan.order), DAY_WAIT_MS);
        if (!days.length) console.warn(`[hub] btnet: none of the ${plan.order.length} day blocks is in yet`);
        // while the newest day block is not in, the day blocks before the 90D window that a window up to
        // NET_FALLBACK_DAYS earlier needs, only when this instance has them (the seed's, or read before): never a lookup
        // or a read for them, never one twice, block ascending
        const have = new Set(days.map((d) => d.block));
        for (const b of fallbackBlocks(plan.f90, have)) {
          const d = netMemo.get(b) ?? seedMemo.get(b);
          if (d) days.push(d);
        }
        days.sort((a, b) => a.block - b.block);
        const asOf = days.reduce((m, d) => Math.max(m, d.ts), 0);
        return { data: { head, d30: plan.d30, f30: plan.f30, f90: plan.f90, monthly: plan.monthly, days }, asOf };
      },
      "btnet",
    ),
);

import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { buildIdentities, type Identities } from "./bittensorIdentity";
import { readBlockRaw, readHead, readIdentitiesRaw, readRecentRaw } from "./bittensorReader";
import { RECENT_MARGIN, buildBlockPrices, buildRecent, rangeBlocks, type BlockPrices, type ChartRange, type SubnetRecent } from "./bittensorRecent";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFromMetadata, createRpc, fetchPost, settle, sized, type Post } from "./sources";
import type { SourceResult } from "./types";

// The subnet screener's loaders (BUILD-SPEC 7.9, hub v3), read on the server only; visitors never call a node:
//
//   key                      what                                                       every
//   hub-bt-recent-v1         prices at the archive head and 1H, 4H, 1D before it        5 min    about 10 KB
//   hub-bt-identity-v1       every SubnetIdentitiesV3 entry (logo URL, website, GitHub)  1 h      about 25 KB
//   hub-bt-prices-at-v1      every subnet's price at ONE fixed block (the chart's 1D     never    about 3 KB each
//                            and 1W readings: block numbers that are multiples of 300 or
//                            1,800, finalized, so the answer never changes)
//
// The archive answers several POSTs at once but works through a batch one call at a time (Dec 3, 2026: five cold
// blocks took 47 s as one batch and 11 s as five POSTs; ten took 11 s as ten POSTs, all 200), so price calls go one
// block per POST, at most ARCHIVE_PARALLEL at a time and ARCHIVE_GAP_MS apart (one limiter for every archive read made
// by this module on this server instance). Failure is as in lib/hub/sources.ts: a throw keeps the last good entry
// (stale, then n/a), settle() turns no entry into { ok: false }, and nothing here throws into the page.

type Builder = ReturnType<typeof builderFromMetadata>;
type Rpc = ReturnType<typeof createRpc>;

const ARCHIVE_PARALLEL = 8;
const ARCHIVE_GAP_MS = 250;

let active = 0;
let lastStart = 0;
const waiting: (() => void)[] = [];
let queue: Promise<void> = Promise.resolve();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Waits for a free slot (at most ARCHIVE_PARALLEL POSTs in flight, starts ARCHIVE_GAP_MS apart). */
function acquire(): Promise<void> {
  const turn = queue.then(async () => {
    while (active >= ARCHIVE_PARALLEL) await new Promise<void>((r) => waiting.push(r));
    const wait = lastStart + ARCHIVE_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    active++;
    lastStart = Date.now();
  });
  queue = turn.catch(() => undefined);
  return turn;
}

function release(): void {
  active--;
  const next = waiting.shift();
  if (next) next();
}

const archivePost: Post = async (url, body, timeoutMs) => {
  await acquire();
  try {
    return await fetchPost(url, body, timeoutMs);
  } finally {
    release();
  }
};

/** An archive client whose POSTs go through the shared limiter (no spacing of its own). */
function archiveRpc(budgetMs: number): Rpc {
  return createRpc({ urls: [BT_ARCHIVE], post: archivePost, gapMs: 0, deadline: Date.now() + budgetMs, callTimeoutMs: 20_000 });
}

// One builder per runtime spec version for this module's reads (the metadata is about 454 KB; lib/hub/chain.ts keeps
// its own for the snapshot and the 30-day history). Concurrent first reads share one metadata request.
const builders = new Map<number, Builder>();
const building = new Map<number, Promise<Builder>>();

function builderFor(rpc: Rpc, specVersion: number, hash: string): Promise<Builder> {
  const hit = builders.get(specVersion);
  if (hit) return Promise.resolve(hit);
  const pending = building.get(specVersion);
  if (pending) return pending;
  const p = (async () => {
    const [hex] = await rpc.batch([["state_call", ["Metadata_metadata_at_version", "0x0f000000", hash]]]);
    const b = builderFromMetadata(hex as string);
    builders.clear();
    builders.set(specVersion, b);
    return b;
  })().finally(() => building.delete(specVersion));
  building.set(specVersion, p);
  return p;
}

/** The newest builder this instance has, or one for the archive's current head. */
async function currentBuilder(rpc: Rpc): Promise<Builder> {
  const known = [...builders.values()];
  if (known.length) return known[known.length - 1];
  const head = await readHead(rpc);
  return builderFor(rpc, head.specVersion, head.hash);
}

const all = <T>(jobs: (() => Promise<T>)[]): Promise<T[]> => Promise.all(jobs.map((j) => j()));

// ---------- 1H, 4H and 1D: every 5 minutes, about 10 POSTs (2 to 11 s cold, the four price calls at once).
const recentCached = unstable_cache(
  async (): Promise<{ data: SubnetRecent; asOf: number }> => {
    const rpc = archiveRpc(25_000);
    const raw = await readRecentRaw(rpc, (spec, hash) => builderFor(rpc, spec, hash), all, RECENT_MARGIN);
    return sized("btrecent", buildRecent(raw));
  },
  ["hub-bt-recent-v1"],
  { revalidate: 300, tags: ["hub-bt-recent"] },
);

// ---------- Identities: once an hour from the public node (lite fallback), 3 to 4 POSTs, 1 s apart.
const identityCached = unstable_cache(
  async (): Promise<{ data: Identities; asOf: number }> => {
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 20_000 });
    const raw = await readIdentitiesRaw(rpc, (spec, hash) => builderFor(rpc, spec, hash));
    return sized("btidentity", { data: buildIdentities(raw), asOf: Date.now() });
  },
  ["hub-bt-identity-v1"],
  { revalidate: 3600, tags: ["hub-bt-identity"] },
);

// ---------- One fixed block's prices, kept for good (a finalized block never changes). Two POSTs when cold.
const blockCached = unstable_cache(
  async (block: number): Promise<BlockPrices> => {
    const rpc = archiveRpc(30_000);
    const b = await currentBuilder(rpc);
    const raw = await readBlockRaw(rpc, b, block);
    return sized("btblock", buildBlockPrices(block, raw.ts, raw.prices));
  },
  ["hub-bt-prices-at-v1"],
  { revalidate: false, tags: ["hub-bt-prices-at"] },
);

/**
 * Prices at the archive head and 1H, 4H and 1D before it (the screener's short columns). One call per page render
 * (React cache): the page starts it before its own sources (preloadScreener) and the screener awaits the same read.
 */
export const getSubnetRecent = cache((): Promise<SourceResult<SubnetRecent>> => settle("bthist", "Bittensor archive node", () => recentCached()));

/** Every subnet's checked logo URL and links, by netuid (the screener's logos, the subnet chart's links). */
export const getSubnetIdentities = cache((): Promise<SourceResult<Identities>> => settle("bittensor", "Bittensor chain", () => identityCached()));

/** Starts the screener's two reads at the top of the page render, so they run alongside the page's own sources. */
export function preloadScreener(): void {
  void getSubnetRecent();
  void getSubnetIdentities();
}

// A block being read by this instance: a second request for it waits for the same read.
const inFlight = new Map<number, Promise<BlockPrices>>();

function readBlock(block: number): Promise<BlockPrices> {
  const hit = inFlight.get(block);
  if (hit) return hit;
  const p = blockCached(block).finally(() => inFlight.delete(block));
  inFlight.set(block, p);
  return p;
}

/**
 * The readings of a range (1D: 25 blocks a reading every 300; 1W: 29, every 1,800) for a chain head: what is cached
 * comes back at once, what is not is read from the archive until `budgetMs` runs out. `rest` settles when every read
 * has finished (the route keeps it running after its answer with after(), so the next request finds them cached).
 */
export async function getSubnetRange(
  range: ChartRange,
  head: number,
  budgetMs: number,
): Promise<{ readings: BlockPrices[]; blocks: number; complete: boolean; rest: Promise<unknown> }> {
  const blocks = rangeBlocks(range, head);
  const jobs = blocks.map((b) => readBlock(b));
  const late = Symbol("late");
  const timer = sleep(budgetMs).then(() => late);
  const got = await Promise.all(jobs.map((j) => Promise.race([j.catch(() => null), timer])));
  const readings = got.filter((g): g is BlockPrices => g !== null && g !== late);
  return { readings, blocks: blocks.length, complete: readings.length === blocks.length, rest: Promise.allSettled(jobs) };
}

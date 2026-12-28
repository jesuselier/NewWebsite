import "server-only";
import { cached } from "./cached";
import { cache } from "react";
import { buildIdentities, type Identities } from "./bittensorIdentity";
import { readBlockRaw, readHead, readIdentitiesRaw, readRecentRaw } from "./bittensorReader";
import { RECENT_MARGIN, buildBlockPrices, buildRecent, keepAnchors, rangeBlocks, type BlockPrices, type ChartRange, type SubnetRecent } from "./bittensorRecent";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, lastGood, latestBuilder, limitedPost, settle, sized, type Builder } from "./sources";
import { buildShorts, readShortsRaw, type BtShorts } from "./shorts";
import type { SourceResult } from "./types";

// The subnet screener's loaders (BUILD-SPEC 7.9, hub v3), read on the server only; visitors never call a node:
//
//   key                      what                                                       every
//   hub-bt-recent-v9         prices at the archive head and 1H, 4H, 1D before it, and   30 min   about 19 KB
//                            each subnet's 24h volume, root proportion and 1D and 7D
//                            TAO flow (the flows, lib/hub/subnetFlows.ts; v1 had no
//                            flows, v2 no TAO flow; v3 since Dec 14, 2026), per
//                            window the chain flow and root's change (v4, Dec 14,
//                            2026, Stake flow: from the same reads, 0 new POSTs), and
//                            per window the subnets the pool check left out, one by
//                            one (v5, Dec 16, 2026: v4 hid a window on one miss), and
//                            the check's counts, the subnets counted although their
//                            pool missed and those with Lending positions (v6, Dec
//                            16, 2026: v5 left every shorted subnet out; the Lending
//                            books ride in the same reads, 0 new POSTs); v7 (Dec 16,
//                            2026): a miss up to 1 TAO counts (subnetFlows.ts
//                            FLOW_OFF_FLOOR_RAO), so no v6 entry's lists are shown;
//                            v8 (same day): the open shorts' lift and proceeds too
//                            (SHORT_BOOK_ITEMS, same reads), so a shorted subnet
//                            whose miss they explain votes in the guard; v9 (Dec 17,
//                            2026): runtime 508's pool tax added back in the pool
//                            check, its rate read at each window end (same reads),
//                            and each window's tax in its sums, so no v8 entry (1D
//                            and 7D hidden by the tax) is shown; same key (Dec 17,
//                            2026, the shorts heatmap's Longs view): the open longs
//                            at the head (Lending.LongLiftTotal, already read), an
//                            older entry simply has none
//   hub-bt-identity-v1       every SubnetIdentitiesV3 entry (logo, links, own line)      1 h      about 45 KB
//   hub-bt-prices-at-v1      every subnet's price at ONE fixed block (the chart's 1D     never    about 3 KB each
//                            and 1W readings: block numbers that are multiples of 300 or
//                            1,800, finalized, so the answer never changes)
//   hub-bt-shorts-v2         every open short on the Lending pallet (Subnet shorts, Dec  30 min   about 5 KB
//                            16, 2026, lib/hub/shorts.ts): 3 POSTs to the public node
//                            (lite fallback) at its finalized head, 6 + S + 2N calls,
//                            50 a POST at most (the nodes' limit), so more POSTs later;
//                            v2 (Dec 16, 2026) keeps the finalized hash of the read, so
//                            the shorter wallets' route reads the same block
//
// The archive answers several POSTs at once but works through a batch one call at a time (Dec 3, 2026: five cold
// blocks took 47 s as one batch and 11 s as five POSTs; ten took 11 s as ten POSTs, all 200), so price calls go one
// block per POST, at most ARCHIVE_PARALLEL at a time and ARCHIVE_GAP_MS apart (one limiter for every archive read made
// by this module on this server instance). Failure is as in lib/hub/sources.ts: a throw keeps the last good entry
// (shown as it is), settle() falls back to this instance's last good answer when there is no entry and turns neither
// into { ok: false }, and nothing here throws into the page.

type Rpc = ReturnType<typeof createRpc>;

const ARCHIVE_PARALLEL = 8;
const ARCHIVE_GAP_MS = 250;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One limiter for every archive POST made by this module on this server instance. */
const archivePost = limitedPost(ARCHIVE_PARALLEL, ARCHIVE_GAP_MS);

/** An archive client whose POSTs go through the shared limiter (no spacing of its own). */
function archiveRpc(budgetMs: number): Rpc {
  return createRpc({ urls: [BT_ARCHIVE], post: archivePost, gapMs: 0, deadline: Date.now() + budgetMs, callTimeoutMs: 20_000 });
}

/** The newest builder this instance has (lib/hub/chain.ts keeps one per spec for every chain read), or one for the archive's current head. */
async function currentBuilder(rpc: Rpc): Promise<Builder> {
  const known = latestBuilder();
  if (known) return known;
  const head = await readHead(rpc);
  return builderFor(rpc, head.specVersion, head.hash);
}

const all = <T>(jobs: (() => Promise<T>)[]): Promise<T[]> => Promise.all(jobs.map((j) => j()));

// ---------- 1H, 4H and 1D: every half hour (10 minutes until Dec 28, 2026: the page's revalidate, which Next lowers to the
// shortest entry its render reads, app/(swarm)/swarm/hub/page.tsx), about 13 POSTs (2 to 11 s cold, the four price
// calls at once). The flows add three of them and no round trip: the netuid list goes with the anchors' times, the
// head's per-subnet maps and the 1D anchor's and 7-day block's maps (one POST, two calls) with the price calls, and
// they may finish at most FLOWS_GRACE_MS (4 s) after the prices. A price call that failed is made once more on its own
// (a failed read costs one to three more POSTs), and an anchor still missing then takes the last good read's while it
// fits its label (keepAnchors: this instance's newest read, its own or the one it last served).
let lastRecent: SubnetRecent | null = null;
const recentCached = cached(
  async (): Promise<{ data: SubnetRecent; asOf: number }> => {
    const rpc = archiveRpc(25_000);
    const raw = await readRecentRaw(rpc, (spec, hash) => builderFor(rpc, spec, hash), all, RECENT_MARGIN);
    const built = buildRecent(raw);
    const served = lastGood<SubnetRecent>("bt-recent");
    const prev = served && (!lastRecent || served.data.headTs > lastRecent.headTs) ? served.data : lastRecent;
    const data = keepAnchors(built.data, prev);
    for (const a of data.anchors) if (a.kept) console.warn(`[hub] bt recent: the ${a.key} anchor did not read; block ${a.block} from an earlier read is kept`);
    lastRecent = data;
    return sized("btrecent", { data, asOf: built.asOf });
  },
  ["hub-bt-recent-v9"],
  { revalidate: 1800, tags: ["hub-bt-recent"] },
);

// ---------- Identities: once an hour from the public node (lite fallback), 3 to 4 POSTs, 1 s apart.
const identityCached = cached(
  async (): Promise<{ data: Identities; asOf: number }> => {
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 20_000 });
    const raw = await readIdentitiesRaw(rpc, (spec, hash) => builderFor(rpc, spec, hash));
    return sized("btidentity", { data: buildIdentities(raw), asOf: Date.now() });
  },
  ["hub-bt-identity-v1"],
  { revalidate: 3600, tags: ["hub-bt-identity"] },
);

// ---------- One fixed block's prices, kept for good (a finalized block never changes). Two POSTs when cold.
const blockCached = cached(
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
 * Prices at the archive head and 1H, 4H and 1D before it (the screener's short columns), with the flows (`data.flows`:
 * Vol (24h), Vol/Cap, Root Prop and the 1D and 7D TAO flow through flowCells in lib/hub/subnetFlows.ts). One call per page render
 * (React cache): the page starts it before its own sources (preloadScreener) and the screener awaits the same read.
 */
export const getSubnetRecent = cache((): Promise<SourceResult<SubnetRecent>> => settle("bthist", "Bittensor archive node", () => recentCached(), "bt-recent"));

/** Every subnet's checked logo URL and links, by netuid (the screener's logos, the subnet chart's links). */
export const getSubnetIdentities = cache((): Promise<SourceResult<Identities>> => settle("bittensor", "Bittensor chain", () => identityCached(), "bt-identity"));

// ---------- Subnet shorts (Dec 16, 2026): every half hour, the page's own window (page.tsx: Next lowers the page's
// revalidate to the shortest entry its render reads, so this one may not be shorter), from the public node with the
// lite fallback, head state only: 3 POSTs (the head and runtime version; the header, the plain Lending items and the
// Positions keys; the Positions values, the cap counters, market_v2 per subnet, position and quote per short), 37 calls
// and about 20 KB of answers on Dec 16, 2026 (lib/hub/shorts.ts readShortsRaw). Both public nodes refuse a batch of
// more than 50 calls, so the last part goes as 2 POSTs once it passes 50 calls (19 shorts on 12 subnets), 3 past 100. The codecs are the snapshot's
// (builderFor, one per spec on this instance), so a warm instance asks for no metadata. A throw anywhere (a node down,
// 429 on both, a spec without the Lending pallet, an answer that does not decode) keeps the last good entry, else
// settle() falls back to this instance's last good read ("bt-shorts"), else the panel reads Unavailable; the chain
// snapshot (hub-bittensor-v3) is a separate entry and never waits on this one. Bump the key when BtShorts changes.
const shortsCached = cached(
  async (): Promise<{ data: BtShorts; asOf: number }> => {
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 20_000 });
    const raw = await readShortsRaw(rpc, (spec, hash) => builderFor(rpc, spec, hash));
    const data = buildShorts(raw);
    return sized("btshorts", { data, asOf: data.ts });
  },
  ["hub-bt-shorts-v2"],
  { revalidate: 1800, tags: ["hub-bt-shorts"] },
);

/** Every open short on the chain (Subnet shorts), once per page render; its time is the read block's. */
export const getShorts = cache((): Promise<SourceResult<BtShorts>> => settle("bittensor", "Bittensor chain", () => shortsCached(), "bt-shorts"));

/** Starts the shorts read at the top of the page render (ShortsPanel awaits the same read). */
export function preloadShorts(): void {
  void getShorts();
}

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

import "server-only";
import { cached } from "./cached";
import { buildBittensor } from "./bittensor";
import { after } from "next/server";
import { cache } from "react";
import { assembleHistory, historyPlan, missingAnchors, readHistoryHead, toSample, type HistoryHead } from "./btHistory";
import { blockHashes, blockTimes, pricesAtHash, readBlockRaw, readHead } from "./bittensorReader";
import { parseCandles } from "./candles";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, HEAD_MARGIN, builderFor, createRpc, fetchPost, latestBuilder, limitedPost, readSnapshot } from "./chain";
// The subnet screener's loaders (lib/hub/sources-subnets.ts, server-only) reach the chain reader through this module.
export { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, ChainUnreachable, builderFor, createRpc, latestBuilder, limitedPost, type Builder } from "./chain";
import { HLP_VAULT, INFO_URL, LEADERBOARD_URL, hlpExclusions, oldestStateTime, parseMarks, parseWhales, pickWhaleCandidates } from "./hyperliquid";
import type {
  AlphaSample,
  BittensorData,
  BtHistory,
  MarksData,
  SourceId,
  SourceResult,
  TaoCandles,
  TopTrader,
  WhaleCandidate,
  WhalesData,
} from "./types";

// Every number on the hub is fetched here, on the server, never by visitors' browsers. Each source is one
// unstable_cache entry (the Data Cache; cacheComponents is off in this app, so this is the supported cache), shared by
// every visitor and every regeneration of the ISR page, so each source is read at most once per window
// (BUILD-SPEC section 6):
//
//   key                         what                                           every    Hyperliquid weight
//   hub-marks-v3                metaAndAssetCtxs: every listed perp (19 KB)     60 s     20
//   hub-whale-candidates-v2     HLP vaultDetails + leaderboard file (ETag)      1 h      20
//   hub-whales-v2               clearinghouseState x (150 + top traders <=15)   60 s     <= 330
//   hub-hl-tao-1d-v1            candleSnapshot TAO 1d since listing             5 min    about 37
//   hub-bittensor-v2            chain snapshot (entrypoint, lite fallback)      5 min    0
//   hub-bt-history-v2           archive head, 30D, 7D and 1D anchor prices      1 h      0
//   hub-bt-day-v1               one day block's alpha prices (archive node)     never    0
//   hub-bt-anchor-v1            an anchor the hourly read missed (by block)     2 days   0
//
// Hyperliquid per IP, steady state: 20 + 330 + 7.4 + 0.3 = about 358 weight a minute, 30% of the 1,200 limit (kept
// under 50% because Vercel egress IPs are shared). The other modules add: the BTC daily candles (sources-sentiment.ts,
// hourly, about 1 a minute) and the top traders' fills (sources-traders.ts, about 1,400 an hour, never more than 400
// in any minute per server instance). A 429 is never retried inside a refresh.
// A fetch inside unstable_cache is never cached on its own and never turns the page dynamic; only these small
// normalised results are stored (the 39 MB leaderboard file never is: the Data Cache refuses items over 2 MB, and
// every entry here is checked against 1.8 MB before it is returned).
//
// Failure: the cached functions throw on any error (BadData, a timeout, a 429). When a stale entry exists,
// unstable_cache keeps serving it (with its original asOf, so the panel reads "stale" and later "Unavailable"); when none
// exists, settle() below returns { ok: false } and the panel says "Unavailable". Nothing here ever throws into the page.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** Below Next's 2 MB Data Cache item limit, with room for the cache's own wrapping. */
const MAX_ENTRY_BYTES = 1_800_000;

export class RateLimited extends Error {
  constructor(what: string) {
    super(`${what}: rate limited (429)`);
    this.name = "RateLimited";
  }
}

/** Refuses to cache an entry the Data Cache would drop (it would then refetch on every regeneration). */
export function sized<T>(what: string, entry: T): T {
  const bytes = JSON.stringify(entry).length;
  if (bytes > MAX_ENTRY_BYTES) throw new Error(`${what}: ${bytes} bytes is too large to cache`);
  return entry;
}

/** One Hyperliquid info call: 10 s at most, and never past `budget` when the caller has an overall time limit. */
export async function hlInfo(body: Record<string, unknown>, budget?: AbortSignal, timeoutMs = 10_000): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const res = await fetch(INFO_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: budget ? AbortSignal.any([timeout, budget]) : timeout,
  });
  if (res.status === 429) throw new RateLimited(`hyperliquid ${String(body.type)}`);
  if (!res.ok) throw new Error(`hyperliquid ${String(body.type)}: HTTP ${res.status}`);
  return res.json();
}

// ---------- Marks: one metaAndAssetCtxs request (weight 20) a minute, the main dex. Every listed perp is kept with its
// name, mark, mark 24 hours ago, 24 hour volume and open interest (179 perps, 19,315 bytes on Dec 4, 2026; the answer
// itself is about 73 KB): the TAO "Now" and the Bittensor section's USD figures and the crypto heatmap
// (MarketHeatmap.tsx) read this one entry, at no extra weight. The Attention Cycle reads nothing (fixed facts only).
// asOf is the time the request was sent (the marks are at least that new).
const marksCached = cached(
  async (): Promise<{ data: MarksData; asOf: number }> => {
    const asOf = Date.now();
    const raw = await hlInfo({ type: "metaAndAssetCtxs" });
    return sized("marks", { data: parseMarks(raw), asOf });
  },
  ["hub-marks-v3"],
  { revalidate: 60, tags: ["hub-marks"] },
);

// ---------- Whale list and top traders: the leaderboard file (regenerated by Hyperliquid about 13 minutes past each
// hour) and the HLP vault family, once an hour. A warm server keeps the file's ETag and answers a 304 from memory.
type Candidates = { whales: WhaleCandidate[]; topTraders: TopTrader[]; leaderboardAt: number; asOf: number };
let leaderboardMemo: { etag: string; exclude: string; picked: Omit<Candidates, "asOf"> } | null = null;

const candidatesCached = cached(
  async (): Promise<Candidates> => {
    const exclude = hlpExclusions(await hlInfo({ type: "vaultDetails", vaultAddress: HLP_VAULT }));
    const excludeKey = [...exclude].sort().join(",");
    const headers: Record<string, string> = { accept: "application/json" };
    if (leaderboardMemo && leaderboardMemo.exclude === excludeKey) headers["if-none-match"] = leaderboardMemo.etag;
    const res = await fetch(LEADERBOARD_URL, { headers, signal: AbortSignal.timeout(30_000) });
    if (res.status === 304 && leaderboardMemo) return sized("candidates", { ...leaderboardMemo.picked, asOf: Date.now() });
    if (res.status === 429) throw new RateLimited("hyperliquid leaderboard");
    if (!res.ok) throw new Error(`hyperliquid leaderboard: HTTP ${res.status}`);
    const { whales, topTraders } = pickWhaleCandidates(await res.json(), exclude);
    // The file's own time ("updated 19:14 UTC" on the Top traders panel), or now when the header is missing or odd.
    const modified = Date.parse(res.headers.get("last-modified") || "");
    const leaderboardAt = Number.isFinite(modified) && modified <= Date.now() + MIN ? modified : Date.now();
    const picked = { whales, topTraders, leaderboardAt };
    const etag = res.headers.get("etag");
    leaderboardMemo = etag ? { etag, exclude: excludeKey, picked } : null;
    return sized("candidates", { ...picked, asOf: Date.now() });
  },
  ["hub-whale-candidates-v2"],
  { revalidate: 3600, tags: ["hub-whales"] },
);

// ---------- Whale positions: one clearinghouseState (weight 2) per account a minute, six at a time: the 150 whales plus
// the top traders that are not among them (at most 15), so at most 330 weight a minute. One refresh has 20 s in all (a
// normal one takes 4 to 7 s) and stops as soon as it is bound to fail (a 429, or more than 20% of accounts failed or
// unread), so a slow or hanging Hyperliquid never holds the page's regeneration past maxDuration: the last good entry is
// served instead (stale, then Unavailable) and the other panels keep updating. Holdings are computed here, from every
// position, and only they and the largest positions are stored (about 40 KB in all).
const WHALE_BUDGET_MS = 20_000;
const whalesCached = cached(
  async (whales: string[], traders: string[]): Promise<{ data: Omit<WhalesData, "topTraders">; asOf: number }> => {
    const whaleSet = new Set(whales);
    const addresses = [...whales, ...traders.filter((a) => !whaleSet.has(a))];
    const answers: { address: string; state: unknown }[] = [];
    const budget = AbortSignal.timeout(WHALE_BUDGET_MS);
    const maxFailed = addresses.length * 0.2;
    let failed = 0;
    let limited = false;
    let next = 0;
    async function worker() {
      while (next < addresses.length && !limited && !budget.aborted && failed <= maxFailed) {
        const address = addresses[next++];
        try {
          answers.push({ address, state: await hlInfo({ type: "clearinghouseState", user: address }, budget) });
        } catch (error) {
          failed++;
          if (error instanceof RateLimited) limited = true; // stop here: no retries inside one refresh
        }
      }
    }
    const started = Date.now();
    await Promise.all(Array.from({ length: 6 }, worker));
    if (limited) throw new RateLimited("hyperliquid clearinghouseState");
    failed = addresses.length - answers.length; // accounts never read (time budget spent, or stopped early) count as failed
    if (failed > maxFailed) {
      throw new Error(`hyperliquid clearinghouseState: ${failed} of ${addresses.length} failed or unread${budget.aborted ? " (20 s budget spent)" : ""}`);
    }
    if (failed) console.warn(`[hub] whales: ${failed} of ${addresses.length} accounts did not answer`);
    const data = parseWhales(answers, { queried: whales.length, whales, traders });
    return sized("whales", { data, asOf: oldestStateTime(answers, started) });
  },
  ["hub-whales-v2"],
  { revalidate: 60, tags: ["hub-whales"] },
);

// ---------- TAO daily candles since listing (1 POST; 1,018 candles on Dec 2, 2026; one request covers up to about
// 5,000), every 5 minutes, about 50 KB.
const taoCached = cached(
  async (): Promise<{ data: TaoCandles; asOf: number }> => {
    const now = Date.now();
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "TAO", interval: "1d", startTime: 0, endTime: now } }, undefined, 15_000);
    return sized("tao", { data: { candles: parseCandles(raw) }, asOf: now });
  },
  ["hub-hl-tao-1d-v1"],
  { revalidate: 300, tags: ["hub-tao"] },
);

/**
 * Local test switch: HUB_FAIL=marks,whales,tao,bittensor,bthist,sentiment makes those sources answer "Unavailable" so the
 * empty states can be rendered and checked with next start. Ignored on Vercel.
 */
function forcedFailure(id: SourceId): boolean {
  if (process.env.VERCEL) return false;
  return (process.env.HUB_FAIL || "").split(",").map((s) => s.trim()).includes(id);
}

export async function settle<T>(id: SourceId, source: string, load: () => Promise<{ data: T; asOf: number }>): Promise<SourceResult<T>> {
  if (forcedFailure(id)) return { ok: false, source, reason: "unreachable" };
  try {
    const { data, asOf } = await load();
    return { ok: true, data, asOf, source };
  } catch (error) {
    const e = error as Error;
    console.error(`[hub] ${id} unavailable: ${e && e.message}`);
    return { ok: false, source, reason: e && e.name === "BadData" ? "bad-data" : e && e.name === "NotBuilt" ? "not-built" : "unreachable" };
  }
}

/** Hyperliquid's perp marks (every listed perp on the main dex), once per page render. */
export const getMarks = cache((): Promise<SourceResult<MarksData>> => settle("marks", "Hyperliquid", () => marksCached()));

/** Whale positions, long vs short, and the top traders with what they hold now. */
export function getWhales(): Promise<SourceResult<WhalesData>> {
  return settle("whales", "Hyperliquid", async () => {
    const c = await candidatesCached();
    // The list may lag (positions are still read live), but not by more than a day.
    if (Date.now() - c.asOf > DAY) throw new Error("whale list is more than 24 hours old");
    const w = await whalesCached(
      c.whales.map((x) => x.address),
      c.topTraders.map((t) => t.address),
    );
    return { data: { ...w.data, topTraders: { asOf: c.leaderboardAt, rows: c.topTraders } }, asOf: w.asOf };
  });
}

/** TAO perpetual daily candles since listing. */
export function getTaoCandles(): Promise<SourceResult<TaoCandles>> {
  return settle("tao", "Hyperliquid", () => taoCached());
}

// ---------- Bittensor: one snapshot of the chain every 5 minutes (3 POSTs to the public node, at least 1 s apart, plus
// the 454 KB metadata once per runtime upgrade per server instance). A busy or unreachable entrypoint is retried once on
// the lite node; after that the last good snapshot stays (stale, then Unavailable), and a layout we cannot decode is
// never guessed.
const bittensorCached = cached(
  async (): Promise<{ data: BittensorData; asOf: number }> => {
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 35_000 });
    const out = buildBittensor(await readSnapshot(rpc));
    const n = out.data.network;
    if (Math.abs(n.paidToSubnetsPerBlockTao - n.blockEmissionTao) > 0.05 * n.blockEmissionTao) {
      console.warn(`[hub] bittensor: subnets were paid ${n.paidToSubnetsPerBlockTao} TAO in block ${n.block}, emission is ${n.blockEmissionTao}`);
    }
    if (n.deregCheck === "mismatch") {
      console.warn(`[hub] bittensor: our deregistration line does not match the chain's (SN${n.chainToPrune}) at block ${n.block}`);
    }
    return sized("bittensor", out);
  },
  ["hub-bittensor-v2"],
  { revalidate: 300, tags: ["hub-bittensor"] },
);

// ---------- Alpha price history, 30 days (BUILD-SPEC 7.6), from the archive node, in two kinds of entries:
//   hub-bt-history-v2  hourly: the archive head (20 blocks behind its finalized tip) and the blocks that move with it,
//                      the 30D, 7D and 1D anchors (lib/hub/btHistory.ts readHistoryHead); about 7 POSTs, 12 KB
//   hub-bt-day-v1      one per day block (a multiple of 7,200), read once and kept for good: a finalized block never
//                      changes; 2 POSTs when cold, about 3 KB each, 30 in use, one new a day
// getBtHistory joins them at render time (assembleHistory). The day entries are looked up here, outside the hourly
// entry, because unstable_cache skips the Data Cache for a cached function called inside another one (Next's
// unstable-cache.js: "when we are nested inside of other unstable_cache's we should bypass cache"): there every day
// would be read from the archive again every hour, which is what lost the oldest days before (btHistory.ts header).
// Every price call is its own POST, at most HIST_PARALLEL at once: the archive answers POSTs in parallel but works
// through a batch one call at a time, and a block a month old takes 2 to 11 s cold (measured one by one, Dec 4, 2026).
// A day that cannot be read (a timeout, a node that does not know the block, an answer that does not decode) is never
// cached: it is a gap for this render, the read keeps going after it (after()), and a later render asks again (not
// before DAY_RETRY_MS on this server instance). A render waits DAY_WAIT_MS at most for missing days, the hourly head
// read is given HEAD_BUDGET_MS: within the page's 60 s maxDuration. Older than about 257 days the price API does not
// exist; do not extend past 180 days without re-measuring.
// Any call of a history read may take what is left of the read's budget: a cold 30 day old block took 6 to 23 s on its
// own (Dec 4, 2026), so under the old 20 s cap the hourly read lost the 30D anchor in some hours (btHistory.ts header).
// A POST's wait for a free slot counts against that time too (limitedPost countWait), so no read runs past its budget.
// An anchor the hourly read still missed (btHistory.ts missingAnchors) is read with the days, as its own entry
// (hub-bt-anchor-v1, by block), within the same DAY_WAIT_MS and DAY_BUDGET_MS (asked again after ANCHOR_RETRY_MS when
// that fails too): the archive finishes a call the client gave up on, so the second ask is quick (0.4 to 0.7 s
// measured, Dec 4). A regeneration spends HEAD_BUDGET_MS at most on the hourly read, then waits DAY_WAIT_MS at most;
// the block reads it leaves running end DAY_BUDGET_MS after they start: 30 + 25 = 55 s at most, under maxDuration.
//   hub-bt-anchor-v1   one anchor block's alpha prices, only when the hourly read missed it; a finalized block never
//                      changes, but a head's anchors are wanted for about an hour, so the entry is kept 2 days
const HIST_PARALLEL = 6;
const HIST_GAP_MS = 150;
const HEAD_BUDGET_MS = 30_000;
const DAY_BUDGET_MS = 25_000;
const DAY_WAIT_MS = 15_000;
const DAY_RETRY_MS = 5 * MIN;
/** A missed anchor is asked again sooner: it moves every hour, and the archive has usually finished the first ask. */
const ANCHOR_RETRY_MS = MIN;

// one limiter for every history POST on this server instance: at most HIST_PARALLEL in flight, starts HIST_GAP_MS apart,
// and a POST's time counts from when it was asked (the wait for a slot included), so a read's deadline holds
const histPost = limitedPost(HIST_PARALLEL, HIST_GAP_MS, fetchPost, { countWait: true });

function histRpc(budgetMs: number): ReturnType<typeof createRpc> {
  // a call may take what is left of the read's budget (a cold month-old price call can take over 20 s), its wait for a
  // slot included
  return createRpc({ urls: [BT_ARCHIVE], post: histPost, gapMs: 0, deadline: Date.now() + budgetMs, callTimeoutMs: budgetMs });
}

const HEAD_READER = { readHead, blockHashes, blockTimes, pricesAtHash };

const btHeadCached = cached(
  async (): Promise<HistoryHead> => {
    const rpc = histRpc(HEAD_BUDGET_MS);
    return sized("bthead", await readHistoryHead(rpc, HEAD_READER, (spec, hash) => builderFor(rpc, spec, hash), HEAD_MARGIN));
  },
  ["hub-bt-history-v2"],
  // its own tag: refreshing the 5-minute chain snapshot never forces an archive read
  { revalidate: 3600, tags: ["hub-bt-history"] },
);

/** One block's sample from the archive (a day block, or an anchor the hourly read missed); throws rather than return a part. */
async function readOneBlock(block: number, what: string): Promise<AlphaSample> {
  const started = Date.now();
  const rpc = histRpc(DAY_BUDGET_MS);
  const known = latestBuilder();
  const b = known ? known : await readHead(rpc).then((tip) => builderFor(rpc, tip.specVersion, tip.hash));
  // readBlockRaw throws when the hash, the time or the prices are missing, so nothing partial is ever cached
  const raw = await readBlockRaw(rpc, b, block);
  const s = toSample({ block, ts: raw.ts, prices: raw.prices });
  if (!s) throw Object.assign(new Error(`bt history: ${what} block ${block} did not give a usable price list`), { name: "BadData" });
  // runs only on a cache miss: one line per anchor the hourly read missed and this read recovered (a failure is warned
  // in loadDays)
  if (what === "anchor") console.warn(`[hub] bthist: anchor block ${block}, missed by the hourly read, read again in ${Date.now() - started} ms`);
  return sized(`bt${what}`, s);
}

const btDayCached = cached((block: number): Promise<AlphaSample> => readOneBlock(block, "day"), ["hub-bt-day-v1"], {
  revalidate: false,
  tags: ["hub-bt-day"],
});

const btAnchorCached = cached((block: number): Promise<AlphaSample> => readOneBlock(block, "anchor"), ["hub-bt-anchor-v1"], {
  revalidate: 2 * 86_400,
  tags: ["hub-bt-anchor"],
});

// Block reads in flight on this instance (a second render waits for the same read), and when a block whose read failed
// may be asked again.
const dayReads = new Map<number, Promise<AlphaSample | null>>();
const dayRetryAt = new Map<number, number>();

/**
 * The day samples and the missed anchors' samples that are cached or can be read within `waitMs`; the rest are gaps
 * for this render (their reads go on after it).
 */
async function loadDays(blocks: number[], anchors: number[], waitMs: number): Promise<AlphaSample[]> {
  const now = Date.now();
  for (const [b, at] of dayRetryAt) if (now >= at) dayRetryAt.delete(b);
  const isAnchor = new Set(anchors);
  // newest first: when a cold fill runs out of time, the gaps are the oldest days
  const jobs = [...new Set([...blocks, ...anchors])].sort((a, b) => b - a).map((block): Promise<AlphaSample | null> => {
    const pending = dayReads.get(block);
    if (pending) return pending;
    if (dayRetryAt.has(block)) return Promise.resolve(null);
    const what = isAnchor.has(block) ? "anchor" : "day";
    const p = (what === "anchor" ? btAnchorCached(block) : btDayCached(block))
      .then(
        (s) => s,
        (error) => {
          dayRetryAt.set(block, Date.now() + (what === "anchor" ? ANCHOR_RETRY_MS : DAY_RETRY_MS));
          console.warn(`[hub] bthist: ${what} block ${block} not read: ${(error as Error)?.message}`);
          return null;
        },
      )
      .finally(() => dayReads.delete(block));
    dayReads.set(block, p);
    return p;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((r) => {
    timer = setTimeout(() => r("late"), waitMs);
  });
  const got = await Promise.all(jobs.map((j) => Promise.race([j, late])));
  clearTimeout(timer);
  if (got.includes("late")) {
    try {
      after(() => Promise.allSettled(jobs));
    } catch {
      // outside a request (a script): the reads finish on their own
    }
  }
  return got.filter((g): g is AlphaSample => g !== null && g !== "late");
}

export function getBittensor(): Promise<SourceResult<BittensorData>> {
  return settle("bittensor", "Bittensor chain", () => bittensorCached());
}

/** The last history this instance assembled (getBtHistory's fallback while a cold fill is still running). */
let lastHistory: ReturnType<typeof assembleHistory> | null = null;

/**
 * 30 days of subnet alpha prices (the small multiples, the screener's 1W, 1M and its 30-day chart, the sum of subnet
 * prices), with the sample at H - 7,200 beside them (lib/hub/btHistory.ts day1Of). One read per page render.
 */
export const getBtHistory = cache(
  (): Promise<SourceResult<BtHistory>> =>
    settle("bthist", "Bittensor archive node", async () => {
      const top = await btHeadCached();
      // the day blocks, and any anchor (30D, 7D, 1D) the hourly read missed: read again as a block of its own
      const days = await loadDays(historyPlan(top.head).days, missingAnchors(top), DAY_WAIT_MS);
      try {
        lastHistory = assembleHistory(top, days);
      } catch (error) {
        // too few days so far (a cold fill still running): the last good history of this instance, if any (stale by its
        // own time, as a cached entry would be)
        if (!lastHistory || lastHistory.asOf > top.headTs) throw error;
        console.warn(`[hub] bthist: ${(error as Error)?.message}; serving the history of ${new Date(lastHistory.asOf).toISOString()}`);
      }
      return lastHistory;
    }),
);

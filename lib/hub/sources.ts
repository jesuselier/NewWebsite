import "server-only";
import { cached } from "./cached";
import { buildBittensor } from "./bittensor";
import { after } from "next/server";
import { cache } from "react";
import { assembleHistory, historyPlan, missingAnchors, readHistoryHead, toSample, type HistoryHead } from "./btHistory";
import { blockHashes, blockTimes, pricesAtHash, readBlockRaw, readHead, readNetAt } from "./bittensorReader";
import { parseCandles } from "./candles";
import { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, HEAD_MARGIN, builderFor, createRpc, fetchPost, historicalBudgetAt, latestBuilder, limitedPost, readRootMetagraph, readSnapshot } from "./chain";
// The subnet screener's loaders (lib/hub/sources-subnets.ts, server-only) reach the chain reader through this module.
export { BT_ARCHIVE, BT_RPC, BT_RPC_FALLBACK, ChainUnreachable, builderFor, createRpc, latestBuilder, limitedPost, type Builder } from "./chain";
import { HLP_VAULT, INFO_URL, LEADERBOARD_URL, hlpExclusions, oldestStateTime, parseMarks, parseWhales, pickWhaleCandidates } from "./hyperliquid";
import { TAO_PERP, mergeFunding, readFundingPages } from "./hyperliquid";
import type { AlphaSample, BittensorData, BtHistory, BtRoot, MarksData, SourceId, SourceOk, SourceResult, TaoCandles, WhaleCandidate, WhalesData } from "./types";
import type { FundingData } from "./types";
import { rootConcentration } from "./staking";
import { FLOW_FROM_BLOCK, NET_NETUIDS, NET_PAUSE_MS, netDayOf, netPlan, takeNetRead, type BtNet, type NetDay } from "./supply";
import { perpRates, type PerpRate } from "./hyperliquid";

// Every number on the hub is fetched here, on the server, never by visitors' browsers. Each source is one
// unstable_cache entry (the Data Cache; cacheComponents is off in this app, so this is the supported cache), shared by
// every visitor and every regeneration of the ISR page, so each source is read at most once per window
// (BUILD-SPEC section 6):
//
//   key                         what                                           every    Hyperliquid weight
//   hub-marks-v4                metaAndAssetCtxs: every listed perp (22 KB)     60 s     20
//   hub-whale-candidates-v3     HLP vaultDetails + leaderboard file (ETag)      1 h      20
//   hub-whales-v6               clearinghouseState x 150                        60 s     300
//   hub-hl-tao-funding-v1       fundingHistory TAO, 90 days, 5 pages            1 day    about 208
//   hub-hl-tao-funding-7d-v1    fundingHistory TAO, 7 days, 1 page              1 h      about 28
//   hub-hl-tao-1d-v1            candleSnapshot TAO 1d since listing             5 min    about 37
//   hub-bittensor-v3            chain snapshot (entrypoint, lite fallback)      5 min    0
//   hub-bt-root-v1              root metagraph: stake concentration only        1 h      0
//   hub-bt-history-v2           archive head, 30D, 7D and 1D anchor prices      1 h      0
//   hub-bt-day-v1               one day block's alpha prices (archive node)     never    0
//   hub-bt-anchor-v1            an anchor the hourly read missed (by block)     2 days   0
//   hub-bt-net-day-v1           one day block's supply, stake and flow counters never    0
//                               (archive node; Supply and Stake flow, Dec 14, 2026)
//
// Hyperliquid per IP, steady state: 20 + 300 + 7.4 + 0.3 + 0.6 = about 328 weight a minute, 27% of the 1,200 limit (kept
// under 50% because Vercel egress IPs are shared). The other modules add the BTC daily candles (sources-sentiment.ts,
// hourly, about 1 a minute). A 429 is never retried inside a refresh. Peaks: the hourly entries (the whale list, the
// BTC candles, the 7 day funding) refresh in the same minute after a deploy, about 463 that minute (39%); once a day the
// 90 day funding read adds about 208 to one minute (the Dec 14 review measured 643 when it was hourly).
// A fetch inside unstable_cache is never cached on its own and never turns the page dynamic; only these small
// normalised results are stored (the 39 MB leaderboard file never is: the Data Cache refuses items over 2 MB, and
// every entry here is checked against 1.8 MB before it is returned).
//
// Failure: the cached functions throw on any error (BadData, a timeout, a 429). When a stale entry exists,
// unstable_cache keeps serving it (with its original asOf; the panel shows those numbers, with an age note once they
// are clearly old). When none exists (a new key after a deploy, an evicted entry), settle() below falls back to the
// last good answer this server instance has seen for that loader; only with neither does it return { ok: false } and
// the panel say "Unavailable" (Jesus, Dec 7, 2026: "they should always have data"). Nothing here ever throws into the
// page.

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
// v4 (Dec 14, 2026, the TAO perp panel): the same answer also keeps TAO's funding, premium, oracle price, 24 hour volume
// in TAO and maximum leverage (MarksData.taoPerp, about 110 bytes): no new request. A v3 entry has none, so it is never read.
const marksCached = cached(
  async (): Promise<MarksEntry> => {
    const asOf = Date.now();
    const raw = await hlInfo({ type: "metaAndAssetCtxs" });
    return sized("marks", { data: parseMarks(raw), asOf, perps: perpRates(raw) });
  },
  ["hub-marks-v4"],
  { revalidate: 60, tags: ["hub-marks"] },
);

/**
 * The marks entry. `perps` (Dec 15, 2026, the Fear & Greed panel's Perps view): every listed perp's funding rate for
 * the hour, from the same answer (lib/hub/hyperliquid.ts perpRates, about 3.5 KB), so the view costs no request and no
 * weight. The key stays v4: an entry written before it has no `perps`, and only the Perps view waits for the next
 * minute's read (getPerpRates fails as "not-built", the view says it waits for that read, never that Hyperliquid did not
 * answer) while every other reader of the marks is served as before; a new key would start cold for all of them. Such
 * an entry reaches a render only while it is under a minute old (a stale one is read again before an ISR render or the
 * build's prerender uses it, unless that read fails), so after a deploy at most the build's own copy and the first
 * minute's page have it.
 */
type MarksEntry = { data: MarksData; asOf: number; perps?: PerpRate[] };

/** One read of the marks entry per page render, shared by getMarks and getPerpRates. */
const marksEntry = cache((): Promise<MarksEntry> => marksCached());

/** Every listed perp's funding rate for the hour, from the marks read (its time is the marks' time). */
export type PerpRates = { rates: PerpRate[] };

/** The Perps view's funding rates: the marks entry's own (no request of its own), with the marks' read time. */
export const getPerpRates = cache(
  (): Promise<SourceResult<PerpRates>> =>
    settle(
      "marks",
      "Hyperliquid",
      async () => {
        const e = await marksEntry();
        // an entry written before the field: Hyperliquid answered, the rates come with the next read
        if (!Array.isArray(e.perps)) throw Object.assign(new Error("hyperliquid: the marks entry predates the funding rates"), { name: "NotBuilt" });
        if (!e.perps.length) throw new Error("hyperliquid: the marks read has no funding rates");
        return { data: { rates: e.perps }, asOf: e.asOf };
      },
      "perp-rates",
    ),
);

// ---------- Whale list: the leaderboard file (regenerated by Hyperliquid about 13 minutes past each hour) and the HLP
// vault family, once an hour. A warm server keeps the file's ETag and answers a 304 from memory. Only the 150 whales are
// kept (about 13 KB); v3 since the top traders' ranking and the file's time left it (Dec 4, 2026).
type Candidates = { whales: WhaleCandidate[]; asOf: number };
let leaderboardMemo: { etag: string; exclude: string; whales: WhaleCandidate[] } | null = null;

const candidatesCached = cached(
  async (): Promise<Candidates> => {
    const exclude = hlpExclusions(await hlInfo({ type: "vaultDetails", vaultAddress: HLP_VAULT }));
    const excludeKey = [...exclude].sort().join(",");
    const headers: Record<string, string> = { accept: "application/json" };
    if (leaderboardMemo && leaderboardMemo.exclude === excludeKey) headers["if-none-match"] = leaderboardMemo.etag;
    const res = await fetch(LEADERBOARD_URL, { headers, signal: AbortSignal.timeout(30_000) });
    if (res.status === 304 && leaderboardMemo) return sized("candidates", { whales: leaderboardMemo.whales, asOf: Date.now() });
    if (res.status === 429) throw new RateLimited("hyperliquid leaderboard");
    if (!res.ok) throw new Error(`hyperliquid leaderboard: HTTP ${res.status}`);
    const { whales } = pickWhaleCandidates(await res.json(), exclude);
    const etag = res.headers.get("etag");
    leaderboardMemo = etag ? { etag, exclude: excludeKey, whales } : null;
    return sized("candidates", { whales, asOf: Date.now() });
  },
  ["hub-whale-candidates-v3"],
  { revalidate: 3600, tags: ["hub-whales"] },
);

// ---------- Whale positions: one clearinghouseState (weight 2) per whale a minute, six at a time: 150 requests, 300
// weight. One refresh has 20 s in all (a normal one takes 4 to 7 s) and stops as soon as it is bound to fail (a 429, or
// more than 20% of accounts failed or unread), so a slow or hanging Hyperliquid never holds the page's regeneration past
// maxDuration: the last good entry is served instead and the other panels keep updating. Only Long vs short's sums per
// coin and its counts are stored, never a position. v3 since the positions list, the top traders' holdings and their
// accounts left it (Dec 4, 2026): a v2 entry is never read, so its old shape cannot reach the page.
// v4 (Dec 7, 2026): one key for every whale list. v3 was keyed by the 150 addresses themselves (unstable_cache adds the
// arguments to the key), and the list is ranked by account value, so nearly every hourly list was a new, empty key: a
// failed first read then had no last good entry to fall back on and the panel read "Unavailable". The entry is now
// read for the current list (whaleList, set by getWhales just before), and a refresh that fails keeps the last list's
// sums, which are still real positions a minute or more old.
// v5 (Dec 14, 2026): each coin's side also keeps its size weighted average entry and its unrealized PnL (CoinSplit), from
// the same answers: no new request, no new weight. About 34 KB on the Dec 14 read (176 coins; v4 was about 16 KB). A v4
// entry has neither, so it is never read.
// v6 (Dec 14, 2026, the TAO perp panel): each coin also keeps its largest single account's notional per side
// (WhalesData.largest: numbers, never an address), for the Whales net tile's concentration guard; byCoin is unchanged.
// About 8 KB more. A v5 entry has none, so it is never read.
const WHALE_BUDGET_MS = 20_000;
let whaleList: string[] = [];
const whalesCached = cached(
  async (): Promise<{ data: WhalesData; asOf: number }> => {
    const addresses = whaleList;
    if (!addresses.length) throw new Error("hyperliquid clearinghouseState: no whale list to read");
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
    const data = parseWhales(answers, { queried: addresses.length, whales: addresses });
    return sized("whales", { data, asOf: oldestStateTime(answers, started) });
  },
  ["hub-whales-v6"],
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
 * Local test switch: HUB_FAIL=marks,whales,tao,bittensor,bthist,sentiment,btroot,btnet,funding makes those sources answer "Unavailable" so the
 * empty states can be rendered and checked with next start. Ignored on Vercel.
 */
function forcedFailure(id: SourceId): boolean {
  if (process.env.VERCEL) return false;
  return (process.env.HUB_FAIL || "").split(",").map((s) => s.trim()).includes(id);
}

/**
 * The last good answer of each loader on this server instance, by its memo key: what a loader falls back to when its
 * cache entry is missing (a new key after a deploy, an evicted entry) and the read fails, or when a capped wait runs
 * out (lastGood). Each entry is one loader's normalised result (the sizes in the table above), so the memo holds a few
 * hundred KB at most.
 */
const goodMemo = new Map<string, SourceOk<unknown>>();

/** The last good answer this instance has for a loader's memo key (settle's `memo`), or null. */
export function lastGood<T>(memo: string): SourceOk<T> | null {
  return (goodMemo.get(memo) as SourceOk<T> | undefined) ?? null;
}

/**
 * Runs a loader and never throws: { ok: true } with its data and read time, or, when it fails, the last good answer
 * this instance has under `memo` (its own, older asOf), or { ok: false } when there is none. `memo` names the loader
 * (one per loader: getSubnetRecent shares getBtHistory's id and source name, but never its memo).
 */
export async function settle<T>(
  id: SourceId,
  source: string,
  load: () => Promise<{ data: T; asOf: number }>,
  memo: string,
): Promise<SourceResult<T>> {
  if (forcedFailure(id)) return { ok: false, source, reason: "unreachable" };
  try {
    const { data, asOf } = await load();
    const prev = lastGood<T>(memo);
    // an older entry than one this instance already served (another cache tier answered): keep showing the newer one
    if (prev && prev.asOf > asOf) return prev;
    const out: SourceOk<T> = { ok: true, data, asOf, source };
    goodMemo.set(memo, out);
    return out;
  } catch (error) {
    const e = error as Error;
    const prev = lastGood<T>(memo);
    if (prev) {
      console.error(`[hub] ${id}: ${e && e.message}; serving the last good answer of ${new Date(prev.asOf).toISOString()}`);
      return prev;
    }
    console.error(`[hub] ${id} unavailable: ${e && e.message}`);
    return { ok: false, source, reason: e && e.name === "BadData" ? "bad-data" : e && e.name === "NotBuilt" ? "not-built" : "unreachable" };
  }
}

/** Hyperliquid's perp marks (every listed perp on the main dex), once per page render. */
export const getMarks = cache((): Promise<SourceResult<MarksData>> => settle("marks", "Hyperliquid", () => marksEntry(), "marks"));

/** Long vs short: the 150 whale accounts' long and short notional by coin. */
export function getWhales(): Promise<SourceResult<WhalesData>> {
  return settle(
    "whales",
    "Hyperliquid",
    async () => {
      const c = await candidatesCached();
      // The list may lag (the positions are still read live, every minute); a list more than a day old is reported,
      // and its accounts' positions are still shown (the old rule hid the panel then).
      if (Date.now() - c.asOf > DAY) console.warn(`[hub] whales: the whale list is from ${new Date(c.asOf).toISOString()}, more than 24 hours old`);
      // the list the whale entry reads when it refreshes (one key for every list: see whalesCached)
      whaleList = c.whales.map((x) => x.address);
      return whalesCached();
    },
    "whales",
  );
}

/** TAO perpetual daily candles since listing. */
export function getTaoCandles(): Promise<SourceResult<TaoCandles>> {
  return settle("tao", "Hyperliquid", () => taoCached(), "tao");
}

// ---------- TAO funding history (Dec 14, 2026, market track B5: the TAO perp panel's Funding 7D avg, its 30D and 90D
// lines and its chart), in two entries (N2 review fix, Dec 14, 2026: one hourly 90 day read put 208 weight into one
// minute, 643 in all with the other hourly reads):
//   hub-hl-tao-funding-v1     the last 90 days, once a day: Hyperliquid answers at most 500 hourly rows a request, so
//                             the 2,160 hours come in 5 pages (each from 1 ms after the last row before it), weight 20
//                             plus 1 per 20 rows, about 208 a day; about 58 KB as [hour, rate] rows
//   hub-hl-tao-funding-7d-v1  the last 7 days, once an hour: 1 page of 168 rows, weight about 28; about 4.5 KB
// The panel merges them by hour, the hourly read winning (lib/hub/hyperliquid.ts mergeFunding), so its newest hours are
// never more than an hour old while older hours, which never change, are read once a day. Paging and the check that a
// read reaches the newest hour are lib/hub/hyperliquid.ts readFundingPages (tested on the 5 page fixture). 20 s for a
// whole read; a page that fails, or a read that stops short of the newest hour, fails the read (the last good entry
// stays). The page sends the browser 168 hourly rows and 90 daily means (lib/hub/charts/funding.ts).
export const FUNDING_DAYS = 90;
export const FUNDING_RECENT_DAYS = 7;
const FUNDING_BUDGET_MS = 20_000;
/** Pages at most: 90 days are 2,160 rows (5 pages of 500). */
const FUNDING_MAX_PAGES = 8;
function readFunding(days: number): Promise<{ data: FundingData; asOf: number }> {
  const asOf = Date.now();
  const budget = AbortSignal.timeout(FUNDING_BUDGET_MS);
  return readFundingPages((body) => hlInfo(body, budget), asOf - days * DAY, asOf, { coin: TAO_PERP, maxPages: FUNDING_MAX_PAGES }).then((rows) =>
    sized("funding", { data: { rows }, asOf }),
  );
}
const fundingHistoryCached = cached(() => readFunding(FUNDING_DAYS), ["hub-hl-tao-funding-v1"], { revalidate: 86_400, tags: ["hub-tao-funding"] });
const fundingRecentCached = cached(() => readFunding(FUNDING_RECENT_DAYS), ["hub-hl-tao-funding-7d-v1"], { revalidate: 3600, tags: ["hub-tao-funding"] });

/**
 * TAO's hourly funding on Hyperliquid over the last 90 days (the TAO perp panel): the daily 90 day read and the hourly
 * 7 day read merged by hour. Its time is the hourly read's (the newest hours'); either read failing with no entry to
 * fall back on fails the whole read, so a 30D or 90D figure is never a mean over the last 7 days alone.
 */
export function getTaoFunding(): Promise<SourceResult<FundingData>> {
  return settle(
    "funding",
    "Hyperliquid",
    async () => {
      const [history, recent] = await Promise.all([fundingHistoryCached(), fundingRecentCached()]);
      return { data: { rows: mergeFunding(history.data.rows, recent.data.rows) }, asOf: recent.asOf };
    },
    "funding",
  );
}

// ---------- Bittensor: one snapshot of the chain every 5 minutes (3 POSTs to the public node, at least 1 s apart, plus
// the 454 KB metadata once per runtime upgrade per server instance). A busy or unreachable entrypoint is retried once on
// the lite node; after that the last good snapshot stays (shown as it is), and a layout we cannot decode is
// never guessed.
const bittensorCached = cached(
  async (): Promise<{ data: BittensorData; asOf: number }> => {
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 35_000 });
    const out = buildBittensor(await readSnapshot(rpc));
    const n = out.data.network;
    const reg = out.data.staking?.registration;
    if (reg && !reg.formulaMatches) console.warn(`[hub] bittensor: our registration cost formula does not match the chain's ${reg.costTao} TAO at block ${n.block}`);
    if (Math.abs(n.paidToSubnetsPerBlockTao - n.blockEmissionTao) > 0.05 * n.blockEmissionTao) {
      console.warn(`[hub] bittensor: subnets were paid ${n.paidToSubnetsPerBlockTao} TAO in block ${n.block}, emission is ${n.blockEmissionTao}`);
    }
    if (n.deregCheck === "mismatch") {
      console.warn(`[hub] bittensor: our deregistration line does not match the chain's (SN${n.chainToPrune}) at block ${n.block}`);
    }
    return sized("bittensor", out);
  },
  ["hub-bittensor-v3"],
  { revalidate: 300, tags: ["hub-bittensor"] },
);

// ---------- Root concentration (Dec 14, 2026, the Staking panel's "Hold half of root"): the root metagraph once an hour,
// off the 5-minute snapshot so a change in its layout can never take the snapshot down. 2 POSTs (head and version,
// then the header, get_metagraph(0) at about 20 KB, and Timestamp.Now), its own 20 s deadline. Only counts and shares
// are kept: chain.ts drops every key before the answer reaches this loader, and nothing here stores one.
const btRootCached = cached(
  async (): Promise<{ data: BtRoot; asOf: number }> => {
    const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + 20_000 });
    const raw = await readRootMetagraph(rpc);
    const stakes = raw.taoStake.map((x) => {
      if (typeof x !== "bigint" || x < BigInt(0)) throw Object.assign(new Error("bittensor: a root stake is not an amount"), { name: "BadData" });
      return x;
    });
    if (!stakes.length) throw Object.assign(new Error("bittensor: the root metagraph lists no UIDs"), { name: "BadData" });
    const asOf = typeof raw.timestamp === "bigint" ? Number(raw.timestamp) : NaN;
    if (!(asOf > 1.6e12 && asOf < 4.1e12) || !(raw.block > 0)) throw Object.assign(new Error("bittensor: the root read has no block time"), { name: "BadData" });
    return sized("btroot", { data: { block: raw.block, permits: raw.permits, ...rootConcentration(stakes) }, asOf });
  },
  ["hub-bt-root-v1"],
  { revalidate: 3600, tags: ["hub-bt-root"] },
);

/** How concentrated root stake is (the root metagraph, hourly). */
export function getRootConcentration(): Promise<SourceResult<BtRoot>> {
  return settle("btroot", "Bittensor chain", () => btRootCached(), "btroot");
}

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
  return settle("bittensor", "Bittensor chain", () => bittensorCached(), "bittensor");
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
        // too few days so far (a cold fill still running): the last good history of this instance, if any (older by its
        // own time, as a cached entry would be)
        if (!lastHistory || lastHistory.asOf > top.headTs) throw error;
        console.warn(`[hub] bthist: ${(error as Error)?.message}; serving the history of ${new Date(lastHistory.asOf).toISOString()}`);
      }
      return lastHistory;
    }, "bthist"),
);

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
// render, outside any other cached function (the nested unstable_cache bypass above), a render waits DAY_WAIT_MS at
// most and the reads go on in after(). A cold fill takes about 25 minutes of renders; until then the page gets the
// plan and the entries in so far (none at first), and the panels show what they can.
/** Cache lookups in flight at once in a render (the reads themselves go one at a time). */
const NET_LOOKUPS = 8;

class Deferred extends Error {
  constructor(block: number) {
    super(`bt net: block ${block} waits for a later pass (archive budget)`);
    this.name = "Deferred";
  }
}

// when this instance started its last new day-block reads, and the one read at a time
const netStarts: number[] = [];
let netTurn: Promise<unknown> = Promise.resolve();

const btNetDayCached = cached(
  (block: number): Promise<NetDay> => {
    // runs only on a cache miss: one read at a time, each taking a place in the pass, or held back (never cached)
    const run = netTurn.then(async (): Promise<NetDay> => {
      if (!takeNetRead(netStarts, Date.now(), historicalBudgetAt())) throw new Deferred(block);
      const rpc = histRpc(DAY_BUDGET_MS);
      const known = latestBuilder();
      const b = known ? known : await readHead(rpc).then((tip) => builderFor(rpc, tip.specVersion, tip.hash));
      // readNetAt throws when the hash, the time or TotalIssuance is missing, so nothing partial is ever cached
      const raw = await readNetAt(rpc, b, block, block >= FLOW_FROM_BLOCK ? NET_NETUIDS : null);
      return sized("btnet", netDayOf(raw));
    });
    netTurn = run.catch(() => undefined);
    return run;
  },
  ["hub-bt-net-day-v1"],
  { revalidate: false, tags: ["hub-bt-net-day"] },
);

// The entries this instance has (a page render needs up to about 130 and they never change), reads in flight, and
// when a block that failed may be asked again.
const netMemo = new Map<number, NetDay>();
const netReads = new Map<number, Promise<NetDay | null>>();
const netRetryAt = new Map<number, number>();

/** One block's entry: this instance's copy, else the Data Cache, else a read; null when it is not in (yet). */
function netBlock(block: number): Promise<NetDay | null> {
  const hit = netMemo.get(block);
  if (hit) return Promise.resolve(hit);
  const pending = netReads.get(block);
  if (pending) return pending;
  if (netRetryAt.has(block)) return Promise.resolve(null);
  const p = btNetDayCached(block)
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
        const days = await loadNet(plan.order, DAY_WAIT_MS);
        if (!days.length) console.warn(`[hub] btnet: none of the ${plan.order.length} day blocks is in yet`);
        const asOf = days.reduce((m, d) => Math.max(m, d.ts), 0);
        return { data: { head, d30: plan.d30, f30: plan.f30, f90: plan.f90, monthly: plan.monthly, days }, asOf };
      },
      "btnet",
    ),
);

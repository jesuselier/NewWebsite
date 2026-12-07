import "server-only";
import { cached } from "./cached";
import { readLiveHead } from "./bittensorReader";
import { decodePrices, okTs, type PriceList } from "./bittensorRecent";
import { parseAllMids } from "./hyperliquid";
import { liveWire, type LiveWire } from "./live";
import { CHAIN_EVERY_MS, MIDS_EVERY_MS, liveReads } from "./liveReads";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, hlInfo, sized } from "./sources";

// The live endpoint's two reads (app/(swarm)/swarm/api/hub/live; the browser asks it every 5 s while the tab is
// visible, lib/hub/live.ts). Visitors never call a source: each read is one Data Cache entry shared by every server
// instance, and each instance asks each entry at most once per window, one ask at a time (lib/hub/liveReads.ts), so the
// sources see a few calls a minute per instance however many tabs are open.
//
//   key                  what                                                      every    weight / node calls
//   hub-live-mids-v1     Hyperliquid allMids: every perp's mid (main dex, 235 on    5 s      2 (12 a minute: 24, per
//                        Dec 7, 2026; about 3.5 KB kept of the 25 KB answer)                instance refreshing it)
//   hub-live-alpha-v1    the finalized head's block, time and every subnet's       12 s     2 POSTs to the public node
//                        alpha price (bittensorReader.ts readLiveHead)                       (3 on an instance's first)
//
// The endpoint's CDN copy (s-maxage=5) bounds how often this runs at all; the per-instance gate bounds how often an
// instance asks the entries (unstable_cache has no cross-request dedupe: each request finding a stale entry would start
// its own refresh); the entries share one read between instances. After a quiet spell the entry's first answer can be
// old: the mids are then read again right away (liveReads.ts MIDS_STALE_MS, one call), and the browser never lets an
// answer older than the page move a number (live.ts: newer reads and blocks only). A read that fails keeps the last
// good one (the entry, else this instance's); with neither, that part is null and the panels keep the numbers they
// have. The endpoint answers by liveReads.ts ANSWER_BY_MS with whatever part is ready.

/** One allMids call at most this long. */
const MIDS_TIMEOUT_MS = 4_000;
/** The chain read's whole budget: the head, the codecs on an instance's first read, the prices (the endpoint answers
 * earlier without it, ANSWER_BY_MS; the read carries on and serves the next request). */
const CHAIN_BUDGET_MS = 8_000;

type Chain = { t: number; block: number; prices: PriceList };

async function readMids(): Promise<{ t: number; mids: Record<string, number> }> {
  const t = Date.now();
  return sized("live mids", { t, mids: parseAllMids(await hlInfo({ type: "allMids" }, undefined, MIDS_TIMEOUT_MS)) });
}

const midsCached = cached(readMids, ["hub-live-mids-v1"], { revalidate: MIDS_EVERY_MS / 1000, tags: ["hub-live"] });

async function readChain(): Promise<Chain> {
  // the public node, the lite node when it is busy; one POST a second at most (createRpc's spacing)
  const rpc = createRpc({ urls: [BT_RPC, BT_RPC_FALLBACK], deadline: Date.now() + CHAIN_BUDGET_MS, callTimeoutMs: 6_000 });
  const raw = await readLiveHead(rpc, (spec, hash) => builderFor(rpc, spec, hash));
  const ts = typeof raw.ts === "bigint" ? Number(raw.ts) : raw.ts;
  const prices = decodePrices(raw.prices);
  if (!okTs(ts)) throw new Error("bittensor live: no block time");
  if (!prices) throw new Error("bittensor live: the prices did not decode");
  return sized("live alpha", { t: ts, block: raw.block, prices });
}

const chainCached = cached(readChain, ["hub-live-alpha-v1"], { revalidate: CHAIN_EVERY_MS / 1000, tags: ["hub-live"] });

// this instance's reads: the gate, the last good read of each part, the deadline
const reads = liveReads<PriceList>({
  midsCached: () => midsCached(),
  readMids,
  chainCached: () => chainCached(),
  warn: (message) => console.error(`[hub] ${message}`),
});

/** The live endpoint's answer: both reads at once; a part the server has never had is null. */
export async function getLive(): Promise<LiveWire> {
  const [hl, bt] = await reads.get();
  return liveWire(hl, bt);
}

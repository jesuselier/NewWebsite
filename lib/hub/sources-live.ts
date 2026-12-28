import "server-only";
import { readLiveHead } from "./bittensorReader";
import { decodePrices, okTs, type PriceList } from "./bittensorRecent";
import { parseAllMids } from "./hyperliquid";
import { liveWire, type LiveWire } from "./live";
import { liveReads } from "./liveReads";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, hlInfo, sized } from "./sources";

// The live endpoint's two reads (app/(swarm)/swarm/api/hub/live; the browser asks it every 5 s while the tab is
// visible, lib/hub/live.ts). Visitors never call a source: each server instance reads each one at most once per window,
// one read at a time, and keeps the answer in its own memory (lib/hub/liveReads.ts, which says why it is not a Data
// Cache entry), so the sources see a few calls a minute per instance however many tabs are open.
//
//   what                                                                    every    weight / node calls
//   Hyperliquid allMids: every perp's mid (main dex, 235 on Dec 7, 2026;    5 s      2 (12 a minute: 24)
//   about 3.5 KB kept of the 25 KB answer)
//   the finalized head's block, time and every subnet's alpha price         12 s     2 POSTs to the public node
//   (bittensorReader.ts readLiveHead)                                                (3 on an instance's first)
//
// The endpoint's CDN copy (s-maxage=5) bounds how often this runs at all. A read that fails keeps this instance's last
// good one; without one, that part is null and the panels keep the numbers they have. The browser never lets an answer
// older than the page move a number (live.ts: newer reads and blocks only). The endpoint answers by ANSWER_BY_MS with
// whatever part is ready.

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

// this instance's reads: the gate, the last good read of each part, the deadline
const reads = liveReads<PriceList>({
  readMids,
  readChain,
  warn: (message) => console.error(`[hub] ${message}`),
});

/** The live endpoint's answer: both reads at once; a part the server has never had is null. */
export async function getLive(): Promise<LiveWire> {
  const [hl, bt] = await reads.get();
  return liveWire(hl, bt);
}

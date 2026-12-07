import "server-only";
import { cached } from "./cached";
import { readLiveHead } from "./bittensorReader";
import { decodePrices, okTs, type PriceList } from "./bittensorRecent";
import { parseAllMids } from "./hyperliquid";
import { liveWire, type LiveWire } from "./live";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, hlInfo, sized } from "./sources";

// The live endpoint's two reads (app/(swarm)/swarm/api/hub/live; the browser asks it every 5 s while the tab is
// visible, lib/hub/live.ts). Visitors never call a source: each read is one Data Cache entry shared by every server
// instance, so the sources see the same few calls however many tabs are open.
//
//   key                  what                                                      every    weight / node calls
//   hub-live-mids-v1     Hyperliquid allMids: every perp's mid (main dex, 235 on    5 s      2 (12 a minute: 24)
//                        Dec 7, 2026; about 3.5 KB kept of the 25 KB answer)
//   hub-live-alpha-v1    the finalized head's block, time and every subnet's       12 s     2 POSTs to the public node
//                        alpha price (bittensorReader.ts readLiveHead)                       (3 on an instance's first)
//
// The endpoint's CDN copy (s-maxage=5) bounds how often this runs at all; the entries bound how often the sources are
// asked. unstable_cache serves a stale entry at once and refreshes it after the answer, so after a quiet spell the
// first answer can be old: the mids are then read again right away (MIDS_STALE_MS, one call), and the browser never
// lets an answer older than the page move a number (live.ts: newer reads and blocks only). A read that fails keeps
// the last good one (the entry, else this instance's memo); with neither, that part is null and the panels keep the
// numbers they have.

/** Mids older than this (an entry left from a quiet spell) are read again before answering. */
const MIDS_STALE_MS = 20_000;
/** One allMids call at most this long (the browser gives the whole request 8 s). */
const MIDS_TIMEOUT_MS = 4_000;
/** The chain read's whole budget: the head, the codecs on an instance's first read, the prices. */
const CHAIN_BUDGET_MS = 8_000;

type Mids = { t: number; mids: Record<string, number> };
type Chain = { t: number; block: number; prices: PriceList };

async function readMids(): Promise<Mids> {
  const t = Date.now();
  return sized("live mids", { t, mids: parseAllMids(await hlInfo({ type: "allMids" }, undefined, MIDS_TIMEOUT_MS)) });
}

const midsCached = cached(
  readMids,
  ["hub-live-mids-v1"],
  { revalidate: 5, tags: ["hub-live"] },
);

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

const chainCached = cached(
  readChain,
  ["hub-live-alpha-v1"],
  { revalidate: 12, tags: ["hub-live"] },
);

// this instance's last good reads, and a fresh mids read already on its way (one at a time)
let midsMemo: Mids | null = null;
let chainMemo: Chain | null = null;
let midsFresh: Promise<Mids | null> | null = null;

const newer = <T extends { t: number }>(a: T | null, b: T | null): T | null => (!a ? b : !b ? a : b.t > a.t ? b : a);

async function liveMids(): Promise<Mids | null> {
  let got: Mids | null = null;
  try {
    got = await midsCached();
  } catch (error) {
    console.error(`[hub] live mids: ${(error as Error)?.message}`);
  }
  midsMemo = newer(midsMemo, got);
  if (midsMemo && Date.now() - midsMemo.t < MIDS_STALE_MS) return midsMemo;
  // a quiet spell left only an old entry: one direct read (the entry refreshes itself meanwhile)
  midsFresh ??= readMids()
    .then((m) => (midsMemo = newer(midsMemo, m)))
    .catch((error) => {
      console.error(`[hub] live mids: ${(error as Error)?.message}`);
      return midsMemo;
    })
    .finally(() => {
      midsFresh = null;
    });
  return midsFresh;
}

async function liveChain(): Promise<Chain | null> {
  try {
    const got = await chainCached();
    if (!chainMemo || got.block >= chainMemo.block) chainMemo = got;
  } catch (error) {
    console.error(`[hub] live alpha: ${(error as Error)?.message}`);
  }
  return chainMemo;
}

/** The live endpoint's answer: both reads at once; a part the server has never had is null. */
export async function getLive(): Promise<LiveWire> {
  const [hl, bt] = await Promise.all([liveMids(), liveChain()]);
  return liveWire(hl, bt);
}

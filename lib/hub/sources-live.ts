import "server-only";
import { readLiveHead } from "./bittensorReader";
import { decodePrices, okTs, type PriceList } from "./bittensorRecent";
import { parseCandles } from "./candles";
import { parseAllMids } from "./hyperliquid";
import { liveWire, type LiveWire } from "./live";
import { KEEP_H } from "./minutes";
import { answerBy, HOURS_EVERY_MS, keptRead, liveReads, type LiveMidsRead } from "./liveReads";
import { BT_RPC, BT_RPC_FALLBACK, builderFor, createRpc, hlInfo, sized } from "./sources";

// The live endpoint's two reads (app/(swarm)/swarm/api/hub/live; the browser asks it about every 9 s while the tab is
// visible, lib/hub/live.ts). Visitors never call a source: each server instance reads each one at most once per window,
// one read at a time, and keeps the answer in its own memory (lib/hub/liveReads.ts, which says why it is not a Data
// Cache entry), so the sources see a few calls a minute per instance however many tabs are open.
//
//   what                                                                    every    weight / node calls
//   Hyperliquid allMids: every perp's mid (main dex, 235 on Dec 7, 2026;    5 s      2 (12 a minute: 24)
//   about 3.5 KB kept of the 25 KB answer)
//   Hyperliquid candleSnapshot TAO 1h, the last day (25 rows): the 24      60 s     20
//   hour low and high, and a chart's newest candles, are newer than the
//   page around them (Dec 28, 2026)
//   the finalized head's block, time and every subnet's alpha price         12 s     2 POSTs to the public node
//   (bittensorReader.ts readLiveHead)                                                (3 on an instance's first)
//
// The endpoint's CDN copy (s-maxage=5) bounds how often this runs at all. A read that fails keeps this instance's last
// good one; without one, that part is null and the panels keep the numbers they have. The browser never lets an answer
// older than the page move a number (live.ts: newer reads and blocks only). The endpoint answers by ANSWER_BY_MS with
// whatever part is ready.

/** One allMids call at most this long. */
const MIDS_TIMEOUT_MS = 4_000;
/** The mids wait this long at most for the candles; later ones serve the next request. */
const HOURS_WAIT_MS = 1_000;
/** The chain read's whole budget: the head, the codecs on an instance's first read, the prices (the endpoint answers
 * earlier without it, ANSWER_BY_MS; the read carries on and serves the next request). */
const CHAIN_BUDGET_MS = 8_000;

type Chain = { t: number; block: number; prices: PriceList };

const hours = keptRead(
  async () => {
    const now = Date.now();
    const raw = await hlInfo({ type: "candleSnapshot", req: { coin: "TAO", interval: "1h", startTime: now - 25 * 3_600_000, endTime: now } }, undefined, MIDS_TIMEOUT_MS);
    return parseCandles(raw).map((c) => c.slice(0, 5));
  },
  HOURS_EVERY_MS,
  (message) => console.error(`[hub] live tao hours: ${message}`),
);

/**
 * TAO's shortest candles, for the Terminal's 1m and 30m (Dec 30, 2026; Jesus: "all subnets should have 1m, 30m, 1h, 4h,
 * 1d, 30d, 1w timeframes"): the newest two hours of minutes, two days of them, and two weeks of half hours. Asked only while
 * a member has such a chart open. The CDN keeps an answer for `keep` seconds, the minutes' only so long that one that
 * ended is in the next answer, or the chart would have to leave it out.
 */
const SHORT = {
  "1m": { interval: "1m", back: 2 * 3_600_000, keep: 15 },
  // as far back as the subnets' own (minutes.ts), packed
  "1m-old": { interval: "1m", back: KEEP_H * 3_600_000, keep: 600 },
  // what a page opened before Jan 2, 2027 still asks for; may go after a week
  "1m-day": { interval: "1m", back: 24 * 3_600_000, keep: 600 },
  "30m": { interval: "30m", back: 14 * 24 * 3_600_000, keep: 600 },
  // the older ones, once for a browser that goes there: as far back as the subnets' own (halfHours.ts), packed
  "30m-old": { interval: "30m", back: 92 * 24 * 3_600_000, keep: 6 * 3_600 },
} as const;
export type ShortFrame = keyof typeof SHORT;
export const isShort = (x: string): x is ShortFrame => Object.hasOwn(SHORT, x);
export const shortKeep = (frame: ShortFrame): number => SHORT[frame].keep;
/** An instance asks no more often than this, a refused question too. */
const SHORT_EVERY_MS = 7_500;
const shorts = new Map(Object.entries(SHORT).map(([frame, { interval, back }]) => [frame, keptRead(
  async () => {
    const now = Date.now();
    return parseCandles(await hlInfo({ type: "candleSnapshot", req: { coin: "TAO", interval, startTime: now - back, endTime: now } })).map((c) => c.slice(0, 5));
  },
  SHORT_EVERY_MS,
  (message) => console.error(`[hub] tao ${frame}: ${message}`),
)]));
/** Start, open, high, low and close of each, oldest first; null: none were ever read. */
export const getTaoBars = (frame: ShortFrame): Promise<number[][] | null> => shorts.get(frame)!.get();

async function readMids(): Promise<LiveMidsRead> {
  const t = Date.now();
  // the mids never wait long for the candles
  const [mids, tao] = await Promise.all([hlInfo({ type: "allMids" }, undefined, MIDS_TIMEOUT_MS), answerBy(hours.get(), HOURS_WAIT_MS, hours.last)]);
  return sized("live mids", { t, mids: parseAllMids(mids), ...(tao ? { tao } : {}) });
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

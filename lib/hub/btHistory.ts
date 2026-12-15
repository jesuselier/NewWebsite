// Subnet alpha price history from the archive node (BUILD-SPEC 7.6). Pure: type-only imports.
//
// - historyPlan / readHistoryHead / assembleHistory: the read behind getBtHistory (lib/hub/sources.ts). The hourly entry
//   (hub-bt-history-v2) holds the archive head and the blocks that move with it (the 30D, 7D and 1D anchors); each day
//   block (a multiple of 7,200) is its own entry (hub-bt-day-v1), read once and kept for good, because a finalized
//   block never changes. assembleHistory joins them into BtHistory (lib/hub/types.ts) at render time.
// - historyBlocks / buildHistory: the blocks and the checks (buildHistory: the samples as one read decoded them).
// - Top 10, the registration filter, 7D / 30D and the shared scale: render time, owned by the Bittensor section.
//
// Why the day blocks are kept apart (Dec 4, 2026): the old read asked for all 33 blocks every hour, six price calls per
// POST. The archive works through a batch one call at a time and a block a month old takes 2 to 11 s cold, so the
// POSTs for the oldest days ran past their 20 s timeout or the 45 s budget, those days came back as gaps, and a read
// with 16 to 24 of 33 samples passed the check and was cached for the hour. The next hour started from scratch on a
// new server instance and lost the same days again: Nov 4 to Nov 12 or Nov 4 to Nov 18 were missing for most of
// Dec 3. Now every price call is its own POST (several at once), and a day that was read once is never read again.
//
// Why the anchors the hourly read missed are read again (Dec 4, 2026): 1M (the 30D change) was n/a on every screener
// row, in the small multiples and in the sum's 30D for whole hours at a time, while 1W had values (the page of 14:37 UTC
// had it on all 133 rows; the pages of 16:18 and 16:52 UTC, with no deploy between, had 1M on every row). H - 216,000
// is a whole number of days behind H, so it is a day block only when H is one: almost always it is a fresh block, read
// by the hourly read and never kept. Its price call is a 30 day old block on an older runtime (spec 486 against 498 at
// the tip), and cold it took 2.4 to 23 s on its own (measured one at a time, Dec 4). In the hours it ran past the 20 s
// call timeout next to the other three calls, it was a gap, cached for the hour; the next hour asked a new cold block,
// which might answer in time or not. The archive finishes a call the client gave up on, and asking again then took 0.4
// to 0.7 s. So the read's calls get what is left of the read's budget, and an anchor the hourly read missed
// (missingAnchors) is read again at render time as a block of its own, like a day, and asked again a minute after a
// failure: n/a for a render or two in such an hour, not for the hour.
import { priceChange } from "./bittensorRecent.ts";
import type { ScreenerRow } from "./screener";
import type { AlphaSample, BittensorData, BtHistory, SubnetRow } from "./types";

export const BLOCKS_PER_DAY = 7200;
/** 30 days and 7 days of blocks at 12 s. */
export const BLOCKS_30D = 216_000;
export const BLOCKS_7D = 50_400;
/** One day of blocks: the 1D anchor (the sum of subnet prices' 1D change) is this far behind the head. */
export const BLOCKS_1D = BLOCKS_PER_DAY;
/** Fewer usable samples than this and the read is not trusted (the last good entry is served instead)... */
export const MIN_SAMPLES = 20;
/** ...unless the head and both anchors (7D and 30D) are among them: then this many is enough, the missing days are gaps. */
export const MIN_SAMPLES_ANCHORED = 16;

class BadData extends Error {
  constructor(message: string) {
    super(`bt history: ${message}`);
    this.name = "BadData";
  }
}

/**
 * The blocks to sample for a finalized head H: H - 216,000 (the 30D anchor), every multiple of 7,200 after it up to
 * H (one a day, the same blocks every refresh of the day), H - 50,400 (the 7D anchor) and H. Sorted, unique: 33 blocks
 * (31 when H is itself a multiple of 7,200).
 */
export function historyBlocks(head: number): number[] {
  if (!Number.isInteger(head) || head <= BLOCKS_30D) throw new BadData(`bad head ${head}`);
  const first = head - BLOCKS_30D;
  const set = new Set<number>([first, head - BLOCKS_7D, head]);
  for (let b = (Math.floor(first / BLOCKS_PER_DAY) + 1) * BLOCKS_PER_DAY; b <= head; b += BLOCKS_PER_DAY) set.add(b);
  return [...set].sort((a, b) => a - b);
}

/** One sample as the chain reader decoded it: `prices` is SwapRuntimeApi.current_alpha_price_all, or null on failure. */
export type RawAlphaSample = { block: number; ts: unknown; prices: unknown };
export type RawAlphaHistory = { head: number; specVersion: number; samples: RawAlphaSample[] };

function toNumber(x: unknown): number {
  if (typeof x === "bigint") return Number(x);
  if (typeof x === "number") return x;
  return NaN;
}

/**
 * One decoded sample, checked and converted, or null when it is not usable (a gap, never interpolated): a time out of
 * range, prices that did not decode, any entry without a whole netuid or with a price that is not a number at or
 * above 0 (the whole sample goes, so a sum over it never silently drops a subnet), or no subnet at all. Prices become
 * TAO per alpha (rao / 1e9), root left out, netuid ascending.
 */
export function toSample(s: RawAlphaSample): AlphaSample | null {
  const ts = toNumber(s.ts);
  if (!Number.isInteger(s.block) || !(ts > 1.6e12 && ts < 4.1e12) || !Array.isArray(s.prices)) return null;
  const prices: [number, number][] = [];
  for (const p of s.prices as { netuid?: unknown; price?: unknown }[]) {
    const netuid = p && typeof p.netuid === "number" ? p.netuid : NaN;
    const price = p ? toNumber(p.price) / 1e9 : NaN;
    if (!Number.isInteger(netuid) || netuid < 0 || !Number.isFinite(price) || price < 0) return null;
    if (netuid !== 0) prices.push([netuid, price]);
  }
  if (!prices.length) return null;
  prices.sort((a, b) => a[0] - b[0]);
  return { block: s.block, ts, prices };
}

/**
 * The usable samples in block order, each later in time than the one before (one out of order is dropped). Throws
 * BadData without the head sample, or with fewer than 20 samples (16 when the head and both anchors are among them:
 * the 7D and 30D numbers are exact and a missing day is a gap in the lines).
 */
function assemble(headBlock: number, specVersion: number, usable: AlphaSample[]): { data: BtHistory; asOf: number } {
  const samples: AlphaSample[] = [];
  let lastTs = -Infinity;
  for (const s of [...usable].sort((a, b) => a.block - b.block)) {
    if (!(s.ts > lastTs) || (samples.length && samples[samples.length - 1].block === s.block)) continue;
    samples.push(s);
    lastTs = s.ts;
  }
  const head = samples.length ? samples[samples.length - 1] : null;
  if (!head || head.block !== headBlock) throw new BadData("the head sample is missing");
  const anchored = samples.some((s) => s.block === headBlock - BLOCKS_30D) && samples.some((s) => s.block === headBlock - BLOCKS_7D);
  if (samples.length < (anchored ? MIN_SAMPLES_ANCHORED : MIN_SAMPLES)) throw new BadData(`only ${samples.length} usable samples`);
  return { data: { head: headBlock, headTs: head.ts, specVersion, samples }, asOf: head.ts };
}

/**
 * Checks the decoded archive samples of one read and keeps the usable ones (toSample, then assemble's order and
 * count checks). Prices become TAO per alpha (rao / 1e9), root left out, netuid ascending.
 */
export function buildHistory(raw: RawAlphaHistory): { data: BtHistory; asOf: number } {
  const usable: AlphaSample[] = [];
  for (const s of raw.samples) {
    const x = toSample(s);
    if (x) usable.push(x);
  }
  return assemble(raw.head, raw.specVersion, usable);
}

/**
 * The blocks of one history read for a head H: `blocks` (historyBlocks: what the history holds), `day1` (H - 7,200, the
 * 1D anchor, kept beside the samples), `days` (the multiples of 7,200 among them, H itself aside: each read once and
 * kept for good) and `fresh` (the rest: H and the anchors that are not on a day boundary, read every hour).
 */
export function historyPlan(head: number): { blocks: number[]; day1: number; days: number[]; fresh: number[] } {
  const blocks = historyBlocks(head);
  const day1 = head - BLOCKS_1D;
  const all = [...new Set([...blocks, day1])].sort((a, b) => a - b);
  const days = all.filter((b) => b % BLOCKS_PER_DAY === 0 && b !== head);
  const fresh = all.filter((b) => !(b % BLOCKS_PER_DAY === 0 && b !== head));
  return { blocks, day1, days, fresh };
}

/** What the hourly entry holds (hub-bt-history-v2): the head, its time and runtime, and the usable fresh samples. */
export type HistoryHead = { head: number; headTs: number; specVersion: number; fresh: AlphaSample[] };

/**
 * The anchors the hourly read has no sample for (H - 216,000, H - 50,400 and H - 7,200 when they are fresh blocks, not
 * day blocks), oldest first. getBtHistory reads each again as a block of its own (one entry per block, the way a day
 * is read), so a slow anchor is a gap for a render or two (the next asks after a minute), not for the hour.
 */
export function missingAnchors(top: HistoryHead): number[] {
  const have = new Set(top.fresh.map((s) => s.block));
  return historyPlan(top.head).fresh.filter((b) => b !== top.head && !have.has(b));
}

/** BtHistory as getBtHistory serves it: with the sample at H - 7,200 (null when the archive did not answer for it). */
export type BtHistory1D = BtHistory & { day1: AlphaSample | null };

/** The 1D anchor's sample of a history from getBtHistory, or null (none read, or an older shape). */
export function day1Of(history: BtHistory): AlphaSample | null {
  const d = (history as Partial<BtHistory1D>).day1;
  return d && typeof d === "object" && Array.isArray(d.prices) ? d : null;
}

/** The parts of lib/hub/bittensorReader.ts the head read uses (handed in: this module keeps type-only imports). */
export type HeadReader<R, B> = {
  readHead: (rpc: R) => Promise<{ hash: string; number: number; specVersion: number }>;
  blockHashes: (rpc: R, blocks: number[]) => Promise<(string | null)[]>;
  blockTimes: (rpc: R, b: B, hashes: (string | null)[]) => Promise<(number | null)[]>;
  pricesAtHash: (rpc: R, b: B, hash: string) => Promise<unknown>;
};

/**
 * The hourly part of the read: the archive's finalized tip, the head `margin` blocks behind it (further back, up to 8
 * times the margin, when the node that answers does not know that block yet: the nodes behind the archive's address
 * are not all at the same height), then the fresh blocks of historyPlan: their hashes (one POST), times (one POST) and
 * prices, one block per POST, all at once (the archive answers POSTs in parallel but works through a batch one call
 * at a time). A fresh block that fails is a gap; without the head's sample the read throws (the last good entry stays).
 */
export async function readHistoryHead<R, B>(
  rpc: R,
  reader: HeadReader<R, B>,
  builderFor: (specVersion: number, hash: string) => Promise<B>,
  margin: number,
): Promise<HistoryHead> {
  const tip = await reader.readHead(rpc);
  const b = await builderFor(tip.specVersion, tip.hash);
  let head = NaN;
  for (const k of [1, 2, 4, 8]) {
    const n = tip.number - margin * k;
    const [hash] = await reader.blockHashes(rpc, [n]);
    if (hash) {
      head = n;
      break;
    }
  }
  if (!Number.isInteger(head)) throw new BadData(`no hash for the blocks ${margin} to ${margin * 8} behind ${tip.number}`);
  const plan = historyPlan(head);
  const hashes = await reader.blockHashes(rpc, plan.fresh);
  const times = await reader.blockTimes(rpc, b, hashes);
  const prices = await Promise.all(hashes.map((h) => (h ? reader.pricesAtHash(rpc, b, h) : Promise.resolve(null))));
  const fresh: AlphaSample[] = [];
  plan.fresh.forEach((block, i) => {
    const s = toSample({ block, ts: times[i], prices: prices[i] });
    if (s) fresh.push(s);
  });
  const top = fresh.find((s) => s.block === head);
  if (!top) throw new BadData(`the head sample (block ${head}) is missing`);
  return { head, headTs: top.ts, specVersion: tip.specVersion, fresh };
}

/**
 * The history from the hourly entry and the day samples that could be read (a day that is missing is a gap, never
 * interpolated), with the same checks as buildHistory, and the 1D anchor's sample beside it.
 */
export function assembleHistory(top: HistoryHead, days: AlphaSample[]): { data: BtHistory1D; asOf: number } {
  const plan = historyPlan(top.head);
  const want = new Set(plan.blocks);
  const byBlock = new Map<number, AlphaSample>();
  for (const s of [...days, ...top.fresh]) byBlock.set(s.block, s);
  const { data, asOf } = assemble(top.head, top.specVersion, [...byBlock.values()].filter((s) => want.has(s.block)));
  const d1 = byBlock.get(plan.day1);
  // the 1D anchor counts only when it is in time order with the head (as every sample of the history is)
  const day1 = d1 && d1.ts < data.headTs ? d1 : null;
  return { data: { ...data, day1 }, asOf };
}

// ------------------------------------------------------------------------------------------------------------------
// Render time (Bittensor section): the shared time frame, the registration filter, the top 10, and 7D / 30D (the
// screener's 1W and 1M). Pure, no DOM; runs on the server (BittensorSection), its output goes to the client as props.

/**
 * A change against an anchor: a fraction, "new" when the subnet registered after the anchor block (the netuid then
 * belonged to an earlier subnet), or null when there is no reading at the anchor (a gap in the archive read): n/a.
 */
export type HistoryChange = number | "new" | null;

/** The anchor a change is measured from: block and its time. */
export type HistoryAnchor = { block: number; ts: number };

/**
 * The shared x of every series: the archive samples (oldest first) and, when the 5-minute snapshot is newer than the
 * archive head, the snapshot as a last point (`live`). The anchors are the samples exactly 216,000 and 50,400 blocks
 * before the head (null when the archive could not answer for that block).
 */
export type HistoryFrame = {
  t: number[];
  blocks: number[];
  live: boolean;
  anchor30: HistoryAnchor | null;
  anchor7: HistoryAnchor | null;
};

/** One subnet's 30-day series for the small multiples and the screener's 1M chart. */
export type SubnetSeries = {
  netuid: number;
  name: string;
  /** Alpha price in TAO at each point of the frame; null before the subnet's current registration or in a gap. */
  prices: (number | null)[];
  /** Price now / price at H - 50,400 - 1 ("new" or null, see HistoryChange). */
  ch7: HistoryChange;
  /** Price now / price at H - 216,000 - 1. */
  ch30: HistoryChange;
  /** The prices 7D and 30D are measured from (TAO per alpha, the anchor samples' own), null unless the change is a
   * number: the browser measures its live price from the same ones (lib/hub/live.ts). */
  ref7: number | null;
  ref30: number | null;
  /** Price now: the snapshot's when it is at or after the archive head, else the head sample's. */
  priceTao: number | null;
};

/** What the history needs of the 5-minute snapshot: its block, its block time (null when unknown) and the subnets. */
export type SnapshotRef = { data: BittensorData; ts: number | null };

/** The frame: every sample, plus the snapshot when its block is newer than the archive head. */
export function historyFrame(history: BtHistory, snapshot: SnapshotRef | null): HistoryFrame {
  const samples = history.samples;
  const live = isLive(history, snapshot);
  const t = samples.map((s) => s.ts);
  const blocks = samples.map((s) => s.block);
  if (live && snapshot) {
    t.push(snapshot.ts as number);
    blocks.push(snapshot.data.network.block);
  }
  const at = (block: number): HistoryAnchor | null => {
    const s = samples.find((x) => x.block === block);
    return s ? { block: s.block, ts: s.ts } : null;
  };
  return { t, blocks, live, anchor30: at(history.head - BLOCKS_30D), anchor7: at(history.head - BLOCKS_7D) };
}

function isLive(history: BtHistory, snapshot: SnapshotRef | null): boolean {
  return !!snapshot && snapshot.ts !== null && snapshot.data.network.block > history.head && snapshot.ts > history.headTs;
}

/** The price of one netuid in a sample (prices are netuid ascending: binary search), or null. */
function priceIn(sample: AlphaSample, netuid: number): number | null {
  const p = sample.prices;
  let lo = 0;
  let hi = p.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (p[mid][0] === netuid) return p[mid][1];
    if (p[mid][0] < netuid) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

/** A change against an anchor block, and the anchor's price when the change is a number (else null). */
function change(now: number | null, history: BtHistory, anchorBlock: number, registeredAt: number, netuid: number): { ch: HistoryChange; ref: number | null } {
  const s = history.samples.find((x) => x.block === anchorBlock);
  if (!s) return { ch: null, ref: null };
  if (anchorBlock < registeredAt) return { ch: "new", ref: null };
  const then = priceIn(s, netuid);
  if (now === null || then === null || !(then > 0)) return { ch: null, ref: null };
  return { ch: priceChange(now, then), ref: then };
}

/**
 * One subnet's series on the frame: readings before its current registration are dropped (the netuid held another
 * subnet then), gaps stay null (never interpolated), the live snapshot price is the last point when the frame has one.
 */
function seriesOf(history: BtHistory, snapshot: SnapshotRef | null, live: boolean, r: SubnetRow): SubnetSeries {
  const prices: (number | null)[] = history.samples.map((s) => (s.block >= r.registeredAt ? priceIn(s, r.netuid) : null));
  if (live) prices.push(r.priceTao);
  const headSample = history.samples[history.samples.length - 1];
  const headPrice = headSample && headSample.block === history.head && headSample.block >= r.registeredAt ? priceIn(headSample, r.netuid) : null;
  // "Now" is the snapshot's price when the snapshot is at or after the archive head (the same block on a fresh read),
  // else the newest archive reading: never an older price than the history itself.
  const atOrAfter = !!snapshot && snapshot.data.network.block >= history.head;
  const now = live || atOrAfter ? r.priceTao : headPrice;
  const c7 = change(now, history, history.head - BLOCKS_7D, r.registeredAt, r.netuid);
  const c30 = change(now, history, history.head - BLOCKS_30D, r.registeredAt, r.netuid);
  return { netuid: r.netuid, name: r.name, prices, ch7: c7.ch, ch30: c30.ch, ref7: c7.ref, ref30: c30.ref, priceTao: now };
}

/** The ten largest subnets by market cap in the 5-minute snapshot (ties by netuid), with their history (BUILD-SPEC 7.6). */
export function topSeries(history: BtHistory, snapshot: SnapshotRef, count = 10): { frame: HistoryFrame; series: SubnetSeries[] } {
  const frame = historyFrame(history, snapshot);
  const top = [...snapshot.data.subnets]
    .filter((r) => r.marketCapTao !== null && r.marketCapTao > 0)
    .sort((a, b) => (b.marketCapTao as number) - (a.marketCapTao as number) || a.netuid - b.netuid)
    .slice(0, count);
  return { frame, series: top.map((r) => seriesOf(history, snapshot, frame.live, r)) };
}

/** 7D, 30D and the 30-day prices of every subnet in the snapshot (the screener's columns), by netuid. */
export function changesByNetuid(history: BtHistory, snapshot: SnapshotRef): Map<number, SubnetSeries> {
  const frame = historyFrame(history, snapshot);
  return new Map(snapshot.data.subnets.map((r) => [r.netuid, seriesOf(history, snapshot, frame.live, r)]));
}

/**
 * A screener row as the browser gets it: the chain's values exactly as read (every number is rounded once, where it is
 * printed: rounding here first made about 1 in 20 changes read 0.1 point off), plus 30D and 7D when the archive
 * history has the subnet.
 */
export function screenerRow(r: SubnetRow, h: SubnetSeries | undefined): ScreenerRow {
  return {
    netuid: r.netuid,
    name: r.name,
    priceTao: r.priceTao,
    priceVsEma: r.priceVsEma,
    marketCapTao: r.marketCapTao,
    poolTao: r.poolTao,
    emissionShare: r.emissionShare,
    protectedDaysLeft: r.protectedDaysLeft,
    started: r.started,
    emissionOn: r.emissionOn,
    deregRank: r.deregRank,
    thinPool: r.thinPool,
    // the pool's alpha and fee rate for the trade cost (TAO hub B4, lib/hub/tradeCost.ts; absent in older snapshots)
    ...(r.alphaInTao !== undefined ? { alphaInTao: r.alphaInTao } : {}),
    ...(r.feeRate !== undefined ? { feeRate: r.feeRate } : {}),
    ...(h ? { ch7: h.ch7, ch30: h.ch30, ref7: h.ref7, ref30: h.ref30 } : {}),
  };
}

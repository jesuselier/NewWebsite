// The subnet screener's short-range price changes (1H, 4H, 1D) and the subnet chart's 1D and 1W series, from the
// archive node. Pure: no I/O, and its one run-time import (subnetFlows.ts) is pure too, so the tests load it with
// Node's type stripping and the browser bundle may use the render-time helpers.
//
// Blocks are nominally 12 s apart, but not exactly: on Dec 3, 2026 the last 300 blocks took 64.6 minutes (12.92 s a
// block) and the last 7,200 took 24.1 hours (12.05 s). So 1H, 4H and 1D are not "300, 1,200 and 7,200 blocks back":
// each anchor is the block whose timestamp is closest to one hour, four hours and one day before the head, found from
// a 12 s guess and one correction by the rate measured between the head and the guess (anchorGuess, anchorRefine,
// closestAnchor). The chart's series use fixed block numbers instead (multiples of 300 or 1,800), which never change,
// so each one is read from the archive once and cached for good (rangeBlocks).
//
// The same read carries the screener's Vol (24h), Vol/Cap and Root Prop (lib/hub/subnetFlows.ts): the TAO swapped
// between the 1D anchor and the head, and the root proportion at the head.
import type { HistoryChange } from "./btHistory";
import { buildFlows, type RawFlows, type SubnetFlows } from "./subnetFlows.ts";

export const BLOCK_MS = 12_000;
/** The archive head sits this many blocks behind the finalized tip (the nodes behind the archive's address differ). */
export const RECENT_MARGIN = 20;

/** The screener's three short changes: their keys, how far back, and the column label. */
export const RECENT_SPANS = [
  { key: "h1", ms: 3_600_000, label: "1H" },
  { key: "h4", ms: 14_400_000, label: "4H" },
  { key: "d1", ms: 86_400_000, label: "1D" },
] as const;
export type RecentKey = (typeof RECENT_SPANS)[number]["key"];

/** Prices of every subnet at one block, TAO per alpha, netuid ascending, root (netuid 0) left out. */
export type PriceList = [netuid: number, price: number][];

/** One anchor of the short changes: the block, its time, and the prices there (null: the archive did not answer). */
export type RecentAnchor = { key: RecentKey; block: number; ts: number; prices: PriceList | null };

/**
 * What the 5-minute cache entry holds (hub-bt-recent-v2, lib/hub/sources-subnets.ts): the prices at the archive head
 * and at the three anchors, and the flows (24h volume and root proportion per subnet; null when they did not load,
 * absent in an entry made before them). About 15 KB.
 */
export type SubnetRecent = { head: number; headTs: number; specVersion: number; prices: PriceList; anchors: RecentAnchor[]; flows?: SubnetFlows | null };

class BadData extends Error {
  constructor(message: string) {
    super(`bt recent: ${message}`);
    this.name = "BadData";
  }
}

function toNumber(x: unknown): number {
  if (typeof x === "bigint") return Number(x);
  if (typeof x === "number") return x;
  return NaN;
}

/** A plausible block time, ms since the epoch (2020 to 2099). */
export function okTs(x: unknown): x is number {
  return typeof x === "number" && x > 1.6e12 && x < 4.1e12;
}

/**
 * SwapRuntimeApi.current_alpha_price_all as decoded (Vec<{ netuid, price }>, price in rao per alpha) to TAO per alpha,
 * root left out, netuid ascending; null when anything in it is not a non-negative number or a netuid is repeated.
 */
export function decodePrices(raw: unknown): PriceList | null {
  if (!Array.isArray(raw)) return null;
  const out: PriceList = [];
  const seen = new Set<number>();
  for (const p of raw as { netuid?: unknown; price?: unknown }[]) {
    const netuid = p && typeof p.netuid === "number" ? p.netuid : NaN;
    const price = p ? toNumber(p.price) / 1e9 : NaN;
    if (!Number.isInteger(netuid) || netuid < 0 || seen.has(netuid) || !Number.isFinite(price) || price < 0) return null;
    seen.add(netuid);
    if (netuid !== 0) out.push([netuid, price]);
  }
  if (!out.length) return null;
  return out.sort((a, b) => a[0] - b[0]);
}

/**
 * A price change, a fraction: the price now against the price at an anchor. The one formula for every alpha price
 * change on the hub (the screener's 1H to 1M, the small multiples' 7D and 30D) on the server and for the browser's
 * live prices (lib/hub/live.ts), so a live cell and a server-rendered cell can never disagree.
 */
export function priceChange(now: number, then: number): number {
  return now / then - 1;
}

/** The price of one netuid in a list (netuid ascending: binary search), or null. */
export function priceOf(list: PriceList | null, netuid: number): number | null {
  if (!list) return null;
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][0] === netuid) return list[mid][1];
    if (list[mid][0] < netuid) lo = mid + 1;
    else hi = mid - 1;
  }
  return null;
}

/** The first guess for the block `spanMs` before `head`, at 12 s a block. */
export function anchorGuess(head: number, spanMs: number): number {
  return head - Math.round(spanMs / BLOCK_MS);
}

/**
 * A better block for "spanMs before the head", from the guess's measured time: the average block time between the
 * guess and the head, applied to the span. Equals the guess when the guess was already right (or its time is unusable).
 */
export function anchorRefine(head: number, headTs: number, guess: number, guessTs: number, spanMs: number): number {
  const blocks = head - guess;
  const ms = headTs - guessTs;
  if (!(blocks > 0) || !(ms > 0)) return guess;
  const perBlock = ms / blocks;
  return head - Math.round(spanMs / perBlock);
}

/** Of the candidates (block and its time), the one closest in time to `target`; ties go to the earlier block. */
export function closestAnchor(candidates: { block: number; ts: number }[], target: number): { block: number; ts: number } | null {
  let best: { block: number; ts: number } | null = null;
  for (const c of candidates) {
    if (!okTs(c.ts)) continue;
    const d = Math.abs(c.ts - target);
    const bd = best ? Math.abs(best.ts - target) : Infinity;
    if (d < bd || (d === bd && best && c.block < best.block)) best = c;
  }
  return best;
}

/** What the chain reader hands back: the head's and each anchor's time and decoded prices (null where a read failed). */
export type RawRecent = {
  head: number;
  specVersion: number;
  headTs: unknown;
  headPrices: unknown;
  anchors: { key: RecentKey; block: number; ts: unknown; prices: unknown }[];
  /** The flows' storage at the head and the 1D anchor (null or absent: not read, or too late). */
  flows?: RawFlows | null;
};

/**
 * Checks the reader's answer: the head must have a time and prices (else BadData: the last good entry stays); an
 * anchor whose prices did not decode, or whose time is not between 0.5 and 1.5 spans before the head, keeps null
 * prices (that column reads n/a). The flows' 24-hour window starts at the 1D anchor only when its time passed the same
 * check; flows that do not look right are left out (null: those columns read n/a), never a failed read.
 */
export function buildRecent(raw: RawRecent): { data: SubnetRecent; asOf: number } {
  const headTs = toNumber(raw.headTs);
  if (!Number.isInteger(raw.head) || raw.head <= 0 || !okTs(headTs)) throw new BadData("no head block or time");
  const prices = decodePrices(raw.headPrices);
  if (!prices) throw new BadData("the head's prices did not decode");
  let from: { block: number; ts: number } | null = null;
  const anchors: RecentAnchor[] = RECENT_SPANS.map((span) => {
    const a = raw.anchors.find((x) => x.key === span.key);
    const ts = a ? toNumber(a.ts) : NaN;
    const age = headTs - ts;
    const ok = !!a && okTs(ts) && a.block < raw.head && age > span.ms * 0.5 && age < span.ms * 1.5;
    if (ok && span.key === "d1") from = { block: a!.block, ts };
    return { key: span.key, block: a ? a.block : 0, ts: okTs(ts) ? ts : 0, prices: ok ? decodePrices(a!.prices) : null };
  });
  let flows: SubnetFlows | null = null;
  try {
    flows = buildFlows(raw.flows, raw.head, from);
  } catch (error) {
    console.warn(`[hub] ${(error as Error)?.message}`);
  }
  return { data: { head: raw.head, headTs, specVersion: raw.specVersion, prices, anchors, flows }, asOf: headTs };
}

/** 1H, 4H and 1D of one subnet: a fraction, "new" (registered after the anchor block), or null (n/a). */
export type RecentChanges = Record<RecentKey, HistoryChange>;

/**
 * Whether a change measured from an anchor read at `anchorTs` to a price read at `nowTs` still answers its label (1H,
 * 4H, 1D): between half and one and a half spans, the same window buildRecent allows between the archive head and an
 * anchor. A price newer than the anchors by more than that (the archive read has failed for a while, so the page and the
 * live prices measure from old anchors) gives n/a, never a 3 hour move under "1H". An unknown time is not checked.
 */
export function spanFits(spanMs: number, anchorTs: number | null | undefined, nowTs: number | null | undefined): boolean {
  if (!okTs(anchorTs) || !okTs(nowTs)) return true;
  const age = nowTs - anchorTs;
  return age > spanMs * 0.5 && age < spanMs * 1.5;
}

/**
 * One subnet's short changes: its price over its price at each anchor, minus 1. The price is the archive head's, or,
 * with `at`, the row's own (the screener shows the 5-minute snapshot's price and measures its changes from that same
 * price, as the browser does with the live price: one basis for the whole table, lib/hub/live.ts), checked against the
 * anchor's time when `at.ts` is known (spanFits). "new" when the subnet registered after the anchor block (the netuid
 * then belonged to an earlier subnet), null when either price is missing or the anchor's is zero. Never a guess.
 */
export function recentChanges(
  recent: SubnetRecent,
  netuid: number,
  registeredAt: number,
  at?: { price: number | null; ts: number | null },
): RecentChanges {
  const now = at ? at.price : recent.head >= registeredAt ? priceOf(recent.prices, netuid) : null;
  const out = {} as RecentChanges;
  for (const span of RECENT_SPANS) {
    const a = recent.anchors.find((x) => x.key === span.key);
    if (!a || !a.prices) out[span.key] = null;
    else if (a.block < registeredAt) out[span.key] = "new";
    else if (at && !spanFits(span.ms, a.ts, at.ts)) out[span.key] = null;
    else {
      const then = priceOf(a.prices, netuid);
      out[span.key] = now !== null && then !== null && then > 0 ? priceChange(now, then) : null;
    }
  }
  return out;
}

/** Each anchor's time, by key (the browser checks its live prices against them with spanFits); absent without one. */
export function anchorTimes(recent: Pick<SubnetRecent, "anchors"> | null): Partial<Record<RecentKey, number>> {
  const out: Partial<Record<RecentKey, number>> = {};
  if (recent) for (const a of recent.anchors) if (a.prices && okTs(a.ts)) out[a.key] = a.ts;
  return out;
}

// ------------------------------------------------------------------------------------------------------------------
// The subnet chart's 1D and 1W ranges (app/(swarm)/swarm/api/hub/subnet/[netuid]/history): fixed blocks, read once.

export type ChartRange = "1d" | "1w";
/** 1D: a reading every 300 blocks (about an hour), 25 in all. 1W: every 1,800 blocks (about 6 hours), 29 in all. */
export const RANGE_STEP: Record<ChartRange, number> = { "1d": 300, "1w": 1800 };
export const RANGE_POINTS: Record<ChartRange, number> = { "1d": 25, "1w": 29 };
/**
 * A range's newest block sits at least this far behind the snapshot's head (about 20 minutes): the archive's nodes can
 * be 40 blocks behind the public node (Dec 3, 2026), and a block they do not know yet would be a gap.
 */
export const RANGE_MARGIN = 100;

/**
 * The blocks of a range for a chain head: the newest multiple of the step at least RANGE_MARGIN blocks behind the head,
 * and the ones before it, oldest first. The same blocks for every request until the head crosses the next multiple.
 */
export function rangeBlocks(range: ChartRange, head: number): number[] {
  const step = RANGE_STEP[range];
  if (!Number.isInteger(head) || head <= step * RANGE_POINTS[range] + RANGE_MARGIN) return [];
  const last = Math.floor((head - RANGE_MARGIN) / step) * step;
  return Array.from({ length: RANGE_POINTS[range] }, (_, i) => last - step * (RANGE_POINTS[range] - 1 - i));
}

/** One reading of every subnet at a fixed block (one cache entry per block). */
export type BlockPrices = { block: number; ts: number; prices: PriceList };

/** The raw answer for one block: its time and decoded prices. */
export function buildBlockPrices(block: number, ts: unknown, prices: unknown): BlockPrices {
  const t = toNumber(ts);
  if (!Number.isInteger(block) || block <= 0 || !okTs(t)) throw new BadData(`no time for block ${block}`);
  const list = decodePrices(prices);
  if (!list) throw new BadData(`the prices at block ${block} did not decode`);
  return { block, ts: t, prices: list };
}

/**
 * One subnet's series from the readings that loaded (any order): times and alpha prices in TAO, oldest first. A
 * reading before the subnet's current registration is left out (the netuid belonged to another subnet then); a block
 * that did not load is simply absent (a gap, never interpolated).
 */
export function rangeSeries(readings: BlockPrices[], netuid: number, registeredAt: number): { t: number[]; p: number[]; blocks: number[] } {
  const rows = readings
    .filter((r) => r.block >= registeredAt)
    .sort((a, b) => a.block - b.block)
    .map((r) => ({ b: r.block, t: r.ts, p: priceOf(r.prices, netuid) }))
    .filter((r): r is { b: number; t: number; p: number } => r.p !== null);
  return { t: rows.map((r) => r.t), p: rows.map((r) => r.p), blocks: rows.map((r) => r.b) };
}

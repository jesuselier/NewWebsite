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
// The same read carries the screener's Vol (24h), Vol/Cap, Root Prop and Flow 1D, and the detail's Flow 7D
// (lib/hub/subnetFlows.ts): the TAO swapped between the 1D anchor and the head, the root proportion at the head, and the
// TAO flow from the 1D anchor and from a block 7 days back (WEEK_SPAN, found like the anchors; no price is read there).
//
// A 1H, 4H or 1D column is never blank across every subnet (E1, Dec 14, 2026; on Dec 7 at 17:47 UTC every subnet's 1H
// read n/a for over an hour): an anchor whose price call failed is read once more on its own (readRecentRaw), else the
// last good read's anchor is kept while it still fits its label (keepAnchors, spanFits), else the screener hides that
// column and the subnet heatmap its window (bittensorScreener.ts hiddenCols).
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
/** The flows' 7-day window: its start block is found like the anchors' (closest in time), checked the same way. */
export const WEEK_SPAN = { key: "w1", ms: 7 * 86_400_000, label: "7D" } as const;

/** Prices of every subnet at one block, TAO per alpha, netuid ascending, root (netuid 0) left out. */
export type PriceList = [netuid: number, price: number][];

/**
 * One anchor of the short changes: the block, its time, and the prices there (null: the archive did not answer).
 * `kept`: taken from an earlier read because this read's failed twice (keepAnchors); its block and time are its own.
 */
export type RecentAnchor = { key: RecentKey; block: number; ts: number; prices: PriceList | null; kept?: true };

/**
 * What the 5-minute cache entry holds (hub-bt-recent-v9, lib/hub/sources-subnets.ts): the prices at the archive head
 * and at the three anchors, and the flows (24h volume, root proportion and the 1D and 7D TAO flow per subnet; null
 * when they did not load, absent in an entry made before them). About 18 KB.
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
  /** The flows' 7-day block and its time (null or absent: not found). */
  week?: { block: number; ts: unknown } | null;
  /** The flows' storage at the head, the 1D anchor and the 7-day block (null or absent: not read, or too late). */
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
  let week: { block: number; ts: number } | null = null;
  if (raw.week) {
    const ts = toNumber(raw.week.ts);
    const age = headTs - ts;
    if (okTs(ts) && raw.week.block < raw.head && age > WEEK_SPAN.ms * 0.5 && age < WEEK_SPAN.ms * 1.5) week = { block: raw.week.block, ts };
  }
  let flows: SubnetFlows | null = null;
  try {
    flows = buildFlows(raw.flows, raw.head, from, week);
  } catch (error) {
    console.warn(`[hub] ${(error as Error)?.message}`);
  }
  return { data: { head: raw.head, headTs, specVersion: raw.specVersion, prices, anchors, flows }, asOf: headTs };
}

/**
 * E1 step 2: an anchor this read could not price (even after its retry) takes the last good read's anchor for the same
 * label while that one still fits it against this read's head (spanFits: an anchor read 5 minutes ago is 1 hour 5
 * minutes before the head, still a 1H; after 30 minutes of failures it is not, and the column hides). Only an anchor
 * with prices and a known time, before this head; it keeps its own block and time (the header's hover title names
 * them) and is marked `kept`. The fresh read itself when nothing is missing or nothing fits.
 */
export function keepAnchors(fresh: SubnetRecent, prev: SubnetRecent | null | undefined): SubnetRecent {
  if (!prev || !Array.isArray(prev.anchors)) return fresh;
  let changed = false;
  const anchors = fresh.anchors.map((a) => {
    if (a.prices) return a;
    const span = RECENT_SPANS.find((s) => s.key === a.key);
    const old = prev.anchors.find((x) => x.key === a.key);
    if (!span || !old || !old.prices || !okTs(old.ts) || !(old.block < fresh.head) || !spanFits(span.ms, old.ts, fresh.headTs)) return a;
    changed = true;
    return { key: old.key, block: old.block, ts: old.ts, prices: old.prices, kept: true as const };
  });
  return changed ? { ...fresh, anchors } : fresh;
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

/** The anchors' times; `hour`: the times of the later prices a 1H can be measured from (hourAnchors), oldest first. */
export type AnchorTimes = Partial<Record<RecentKey, number>> & { hour?: number[] };
/** Every subnet's price at one block. */
export type PriceReading = { block: number; ts: number; prices: PriceList };

/** The most later prices a page carries: an hour's, about ten minutes apart. */
const HOUR_STEPS = 7;
/**
 * The 1H's own anchors (Dec 28, 2026: the page is made again every half hour, so one price about an hour before it was
 * soon an hour and a half old, and the column hid). Of the recent read's 1H anchor and the ten minute readings
 * (sources-trend.ts) the one closest to an hour before the rows' prices (`nowTs`) takes the anchor's place, and the ones
 * after it go along: as the prices move on, the browser measures from the one an hour before them (live.ts). The read
 * as it was, and none, where no reading fits an hour.
 */
export function hourAnchors(recent: SubnetRecent, readings: readonly PriceReading[], nowTs: number): { recent: SubnetRecent; hour: PriceReading[] } {
  const span = RECENT_SPANS[0];
  const own = recent.anchors.find((a) => a.key === span.key);
  const pool = [...(own && own.prices ? [{ block: own.block, ts: own.ts, prices: own.prices }] : []), ...readings]
    .filter((r) => okTs(r.ts) && r.ts <= nowTs)
    .sort((a, b) => a.ts - b.ts);
  const i = nearestTo(pool.map((r) => r.ts), nowTs - span.ms);
  const at = pool[i];
  if (!at || !spanFits(span.ms, at.ts, nowTs)) return { recent, hour: [] };
  const hour: PriceReading[] = [];
  // two readings under five minutes apart are one
  for (const r of pool.slice(i + 1)) if (r.ts - (hour.at(-1) ?? at).ts >= 300_000 && hour.length < HOUR_STEPS) hour.push(r);
  if (own && own.prices && at.block === own.block) return { recent, hour };
  return { recent: { ...recent, anchors: recent.anchors.map((a) => (a.key === span.key ? { key: a.key, block: at.block, ts: at.ts, prices: at.prices } : a)) }, hour };
}
function nearestTo(ts: readonly number[], want: number): number {
  let best = -1;
  ts.forEach((t, i) => {
    if (best < 0 || Math.abs(t - want) < Math.abs(ts[best] - want)) best = i;
  });
  return best;
}
/** Which price a 1H read at `now` is measured from: -1 the anchor itself, else its place in `hour`; and that price's time. */
export function hourAt(anchors: AnchorTimes, now: number): { i: number; ts: number | undefined } {
  const ts = [...(anchors.h1 === undefined ? [] : [anchors.h1]), ...(anchors.hour ?? [])];
  const k = nearestTo(ts, now - RECENT_SPANS[0].ms);
  return { i: anchors.h1 === undefined ? k : k - 1, ts: ts[k] };
}

/** Each anchor's time, by key (the browser checks its live prices against them with spanFits); absent without one. */
export function anchorTimes(recent: Pick<SubnetRecent, "anchors"> | null): AnchorTimes {
  const out: AnchorTimes = {};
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

// Subnet alpha price history from the archive node (BUILD-SPEC 7.6). Pure: type-only imports.
//
// - historyBlocks / buildHistory: used INSIDE the cached archive read (lib/hub/sources.ts hub-bt-history-v1, through
//   readAlphaHistory in lib/hub/chain.ts). Built by the foundation stage; BtHistory (lib/hub/types.ts) is what the cache
//   holds.
// - Top 10, the registration filter, 7D / 30D and the shared scale: render time, owned by the Bittensor section.
import type { ScreenerRow } from "./screener";
import type { AlphaSample, BittensorData, BtHistory, SubnetRow } from "./types";

export const BLOCKS_PER_DAY = 7200;
/** 30 days and 7 days of blocks at 12 s. */
export const BLOCKS_30D = 216_000;
export const BLOCKS_7D = 50_400;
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
 * Checks the decoded archive samples and keeps the usable ones: a sample whose prices did not decode, or whose time is
 * out of order or out of range, is dropped (a gap, never interpolated). Prices become TAO per alpha (rao / 1e9), root
 * left out, netuid ascending. Throws BadData without the head sample, or with fewer than 20 samples (16 when the head
 * and both anchors are among them: the 7D and 30D numbers are exact and a missing day is a gap in the lines).
 */
export function buildHistory(raw: RawAlphaHistory): { data: BtHistory; asOf: number } {
  const samples: AlphaSample[] = [];
  let lastTs = -Infinity;
  for (const s of [...raw.samples].sort((a, b) => a.block - b.block)) {
    const ts = toNumber(s.ts);
    if (!(ts > 1.6e12 && ts < 4.1e12) || !(ts > lastTs) || !Array.isArray(s.prices)) continue;
    const prices: [number, number][] = [];
    let ok = true;
    for (const p of s.prices as { netuid?: unknown; price?: unknown }[]) {
      const netuid = p && typeof p.netuid === "number" ? p.netuid : NaN;
      const price = p ? toNumber(p.price) / 1e9 : NaN;
      if (!Number.isInteger(netuid) || netuid < 0 || !Number.isFinite(price) || price < 0) {
        ok = false;
        break;
      }
      if (netuid !== 0) prices.push([netuid, price]);
    }
    if (!ok || !prices.length) continue;
    prices.sort((a, b) => a[0] - b[0]);
    samples.push({ block: s.block, ts, prices });
    lastTs = ts;
  }
  const head = samples.length ? samples[samples.length - 1] : null;
  if (!head || head.block !== raw.head) throw new BadData("the head sample is missing");
  const anchored = samples.some((s) => s.block === raw.head - BLOCKS_30D) && samples.some((s) => s.block === raw.head - BLOCKS_7D);
  if (samples.length < (anchored ? MIN_SAMPLES_ANCHORED : MIN_SAMPLES)) throw new BadData(`only ${samples.length} usable samples`);
  return { data: { head: raw.head, headTs: head.ts, specVersion: raw.specVersion, samples }, asOf: head.ts };
}

// ------------------------------------------------------------------------------------------------------------------
// Render time (Bittensor section): the shared time frame, the registration filter, the top 10, 7D / 30D and the
// screener's sparklines. Pure, no DOM; runs on the server (BittensorSection), its output goes to the client as props.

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

/** One subnet's 30-day series for the small multiples and the screener's sparkline. */
export type SubnetSeries = {
  netuid: number;
  name: string;
  /** Alpha price in TAO at each point of the frame; null before the subnet's current registration or in a gap. */
  prices: (number | null)[];
  /** Price now / price at H - 50,400 - 1 ("new" or null, see HistoryChange). */
  ch7: HistoryChange;
  /** Price now / price at H - 216,000 - 1. */
  ch30: HistoryChange;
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

function change(now: number | null, history: BtHistory, anchorBlock: number, registeredAt: number, netuid: number): HistoryChange {
  const s = history.samples.find((x) => x.block === anchorBlock);
  if (!s) return null;
  if (anchorBlock < registeredAt) return "new";
  const then = priceIn(s, netuid);
  if (now === null || then === null || !(then > 0)) return null;
  return now / then - 1;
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
  return {
    netuid: r.netuid,
    name: r.name,
    prices,
    ch7: change(now, history, history.head - BLOCKS_7D, r.registeredAt, r.netuid),
    ch30: change(now, history, history.head - BLOCKS_30D, r.registeredAt, r.netuid),
    priceTao: now,
  };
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

/** A sparkline as two integer path strings: the parts above its first point (up) and below it (down); z is the
 * first point's level (the baseline drawn under it). */
export type Spark = { u: string; d: string; z: number };
export const SPARK_W = 96;
export const SPARK_H = 26;

/**
 * The screener's 30-day line (BUILD-SPEC 7.9): 96 x 26 px, its own y scale holding 0 (the first reading), split at the
 * first reading's level into an up path and a down path (no clip paths, no ids), integer coordinates, so a row costs
 * about 200 bytes of props. null with fewer than two readings ("new" in the cells instead).
 */
export function sparkPaths(prices: (number | null)[], w = SPARK_W, h = SPARK_H): Spark | null {
  const n = prices.length;
  const firstIdx = prices.findIndex((p) => p !== null && p > 0);
  const readings = prices.filter((p) => p !== null && p > 0).length;
  if (firstIdx < 0 || readings < 2 || n < 2) return null;
  const base = prices[firstIdx] as number;
  const v = prices.map((p) => (p !== null && p > 0 ? p / base - 1 : null));
  const vals = v.filter((x): x is number => x !== null);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const span = hi - lo || 1;
  const X = (i: number) => 1 + (i / (n - 1)) * (w - 6);
  const Y = (x: number) => 2 + (1 - (x - lo) / span) * (h - 4);
  const z = Y(0);
  const pts: ([number, number] | null)[] = v.map((x, i) => (x === null ? null : [X(i), Y(x)]));
  const out = { u: [] as [number, number][][], d: [] as [number, number][][] };
  const add = (side: "u" | "d", a: [number, number], b: [number, number]) => {
    const runs = out[side];
    const last = runs.length ? runs[runs.length - 1] : null;
    const tail = last ? last[last.length - 1] : null;
    if (last && tail && tail[0] === a[0] && tail[1] === a[1]) last.push(b);
    else runs.push([a, b]);
  };
  const sideOf = (y: number): "u" | "d" | null => (y < z - 1e-9 ? "u" : y > z + 1e-9 ? "d" : null);
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    if (!a || !b) continue;
    const sa = sideOf(a[1]);
    const sb = sideOf(b[1]);
    if (sa && sb && sa !== sb) {
      const k = (z - a[1]) / (b[1] - a[1]);
      const c: [number, number] = [a[0] + k * (b[0] - a[0]), z];
      add(sa, a, c);
      add(sb, c, b);
    } else add(sa ?? sb ?? "u", a, b);
  }
  const path = (runs: [number, number][][]) =>
    runs
      .map((run) => {
        let d = "";
        let px = 0;
        let py = 0;
        run.forEach(([x, y], j) => {
          const ix = Math.round(x);
          const iy = Math.round(y);
          if (j === 0) d += `M${ix},${iy}`;
          else if (ix !== px || iy !== py) d += `l${ix - px},${iy - py}`;
          px = ix;
          py = iy;
        });
        return d;
      })
      .join("");
  return { u: path(out.u), d: path(out.d), z: Math.round(z) };
}

/**
 * A screener row as the browser gets it: the chain's values exactly as read (every number is rounded once, where it is
 * printed: rounding here first made about 1 in 20 changes read 0.1 point off), plus 30D, 7D and the sparkline when the
 * archive history has the subnet.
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
    ...(h ? { ch7: h.ch7, ch30: h.ch30, spark: sparkPaths(h.prices) } : {}),
  };
}

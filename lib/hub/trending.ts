// Trending subnets (Jesus, Dec 21, 2026: "take off Fear & Greed tab and instead replace that section w/ a trending tab
// that puts % moves on subnets on Bittensor / So if a subnet moves more than 5% in a certain time frame it plops it up &
// it has the most recent subnet move on the top"): the subnets whose alpha price moved more than TREND_MIN within one
// hour or four, newest move first.
//
// The rule, one function for the server's readings and the browser's live prices (stepTrend), so the two can never
// disagree:
// - A move is on the list from the first reading where the change over the window passes 5% either way. Its time is when
//   the price itself got that far from the one it is measured from (movedAt): the change also passes 5% while the price
//   stands still, when the price of an hour ago becomes a lower one. Fuse stood on top with "2 min ago" and 11% while
//   nobody had traded it for 23 minutes (Jesus, Dec 30, 2026: "i don't understand how fuse got into trending 2 mins ago if
//   it has nothing on the fuse trades section"): two sells an hour before had just become the price it was measured from.
// - While it lasts, its size is the largest change reached. It ends once the change is back under TREND_REARM (3%), so a
//   price that hovers around 5% is one move, not one every few minutes; or when the price passes 5% the other way, which
//   is a new move.
// - One row a subnet: its newest move.
// Readings: every subnet's price at blocks TREND_STEP (about 10 minutes) apart (lib/hub/sources-trend.ts), the screener's
// archive read and the chain snapshot. A price from before a subnet's registration is never used (the number belonged to
// another subnet then). Pure: run-time imports only from the hub's pure modules, by .ts path.
import { priceChange, type PriceList } from "./bittensorRecent.ts";

/** A move is a change over the window of more than this, either way. */
export const TREND_MIN = 0.05;
/** A move is over once the change is back under this. */
export const TREND_REARM = 0.03;
/** The windows, the first one shown first. The keys are the screener's own (ScreenerItem.h1, h4). */
export const TREND_SPANS = [
  { key: "h1", ms: 3_600_000, label: "1H", words: "an hour" },
  { key: "h4", ms: 14_400_000, label: "4H", words: "4 hours" },
] as const;
export type TrendKey = (typeof TREND_SPANS)[number]["key"];
/** Moves that started longer ago than this leave the list. */
export const TREND_KEEP_MS = 86_400_000;
/** Live prices further apart than this do not say when a move between them started. */
export const TREND_GAP_MS = 120_000;
/** Rows shown before "Show all", and on a phone. */
export const TREND_ROWS = 10;
export const TREND_ROWS_PHONE = 8;

/**
 * A subnet's newest move: when it started (ms: the first reading whose price is past 5%), its largest change (a fraction, signed), and
 * whether it still lasts. `from`: the browser's reading before was over TREND_GAP_MS older (the page was just opened, or
 * the tab was away), so all that is known is that it started after `from`.
 */
export type TrendMove = { netuid: number; at: number; ch: number; on: boolean; from?: number; /** The reading it was found at, when that is later than its start. */ by?: number };
export type TrendMoves = Record<TrendKey, TrendMove[]>;

/** Every subnet's price at one block. */
export type TrendReading = { block: number; ts: number; prices: PriceList };

// ---------- the blocks to read

/** Blocks between two readings (about 10 minutes). */
export const TREND_STEP = 50;
/** Readings are kept by the hour: 300 blocks, 6 readings, from a multiple of 300. */
export const TREND_HOUR = 300;
/** The newest reading is at least this far behind the snapshot: the public nodes are a few blocks apart. */
export const TREND_MARGIN = 10;
/** Whole hours kept: the list's day and the longest window before it. */
export const TREND_HOURS = 28;

/** The readings for a snapshot: the whole hours (each by its first block), and the blocks of the hour still filling. */
export type TrendPlan = { hours: number[]; open: number[] };

/** An hour's reading blocks. */
export function hourBlocks(hour: number): number[] {
  return Array.from({ length: TREND_HOUR / TREND_STEP }, (_, i) => hour + TREND_STEP * i);
}

/** The plan for a snapshot at `head`, or null for a head too low to have one. */
export function trendPlan(head: number): TrendPlan | null {
  if (!Number.isInteger(head) || head <= TREND_HOUR * (TREND_HOURS + 2)) return null;
  const last = Math.floor((head - TREND_MARGIN) / TREND_STEP) * TREND_STEP;
  const from = Math.floor((last + TREND_STEP) / TREND_HOUR) * TREND_HOUR;
  return {
    hours: Array.from({ length: TREND_HOURS }, (_, i) => from - TREND_HOUR * (i + 1)),
    open: hourBlocks(from).filter((b) => b <= last),
  };
}

/**
 * The plan's blocks in the order to read them when some are missing: the newest hour's worth, then one an hour over the
 * whole span (so a cold start has the whole day, coarsely, first), then the rest, newest first.
 */
export function trendOrder(plan: TrendPlan): number[] {
  const all = [...plan.open, ...plan.hours.flatMap(hourBlocks)];
  const last = Math.max(...all);
  const turn = (b: number) => (b > last - TREND_HOUR ? 0 : b % TREND_HOUR === 0 ? 1 : 2);
  return all.sort((a, b) => turn(a) - turn(b) || b - a);
}

/** An hour's readings as the cache keeps them: the times, the subnets, and per reading their prices in rao (null: none). */
export type TrendHour = { ts: (number | null)[]; n: number[]; p: ((number | null)[] | null)[] };

/** `readings`: the hour's readings by hourBlocks' order, null where the node did not answer. */
export function packHour(readings: (TrendReading | null)[]): TrendHour {
  const n = [...new Set(readings.flatMap((r) => (r ? r.prices.map(([netuid]) => netuid) : [])))].sort((a, b) => a - b);
  return {
    ts: readings.map((r) => (r ? r.ts : null)),
    n,
    p: readings.map((r) => {
      if (!r) return null;
      const by = new Map(r.prices);
      return n.map((netuid) => {
        const v = by.get(netuid);
        return v === undefined ? null : Math.round(v * 1e9);
      });
    }),
  };
}

export function unpackHour(hour: number, h: TrendHour): TrendReading[] {
  return hourBlocks(hour).flatMap((block, i) => {
    const ts = h.ts[i];
    const p = h.p[i];
    if (typeof ts !== "number" || !p) return [];
    return [{ block, ts, prices: h.n.flatMap((netuid, k): PriceList => (typeof p[k] === "number" ? [[netuid, p[k] / 1e9]] : [])) }];
  });
}

/**
 * `readings`, and the `others` before the snapshot (`headTs`) that are over a step from any of them (the candles' hours):
 * the day stays whole at one reading an hour where the 10-minute ones are missing. The others know their time and not
 * their block, which is counted back from the snapshot's (`head`) at 12 seconds a block.
 */
export function fillGaps(readings: TrendReading[], others: readonly { ts: number; prices: PriceList }[], head: number, headTs: number): TrendReading[] {
  const step = TREND_STEP * 12_000;
  const more = others.filter((o) => o.ts < headTs && !readings.some((r) => Math.abs(r.ts - o.ts) < step));
  return [...readings, ...more.map((o) => ({ block: head - Math.round((headTs - o.ts) / 12_000), ts: o.ts, prices: o.prices }))];
}

// ---------- the rule

/** Newest first; at the same time the larger move first, then the lower number. */
export function sortMoves(moves: TrendMove[]): TrendMove[] {
  return [...moves].sort((a, b) => b.at - a.at || Math.abs(b.ch) - Math.abs(a.ch) || a.netuid - b.netuid);
}

/**
 * When the price got to where it is: the first of the readings in a row, up to now, that are past 5% from the price the
 * change `ch` is measured from (`then`), the same way. `later`: the readings between that one and now, oldest first.
 * Null: none of them is, so it is now that it passed.
 */
export function movedAt(then: number, ch: number, later: readonly (readonly [t: number, price: number | null | undefined])[]): number | null {
  let at: number | null = null;
  for (let k = later.length - 1; k >= 0; k--) {
    const [t, p] = later[k];
    if (!p) continue;
    const c = priceChange(p, then);
    if (Math.abs(c) <= TREND_MIN || c > 0 !== ch > 0) break;
    at = t;
  }
  return at;
}

/**
 * The moves after one more reading at `t`: `changes` is each subnet's change over the window at that reading (a subnet
 * without one keeps the move it has). Moves that started over TREND_KEEP_MS before `t` leave. The same array when
 * nothing changed. `prev`: the live price's reading before, for a new move's `from`. `began`: when a new move's price got
 * there (movedAt); null: just now.
 */
export function stepTrend(moves: TrendMove[], changes: Iterable<readonly [netuid: number, ch: number]>, t: number, prev?: number, began?: (netuid: number, ch: number) => number | null): TrendMove[] {
  const since = prev !== undefined && t - prev > TREND_GAP_MS ? { from: prev } : {};
  const by = new Map<number, TrendMove>();
  for (const m of moves) if (m.at > t - TREND_KEEP_MS) by.set(m.netuid, m);
  let changed = by.size !== moves.length;
  for (const [netuid, ch] of changes) {
    if (!Number.isFinite(ch)) continue;
    const size = Math.abs(ch);
    const m = by.get(netuid);
    const going = m !== undefined && m.on && m.ch > 0 === ch > 0;
    let next = m;
    if (going) next = size < TREND_REARM ? { ...m, on: false } : size > Math.abs(m.ch) ? { ...m, ch } : m;
    else if (size > TREND_MIN) {
      const was = began?.(netuid, ch) ?? t;
      // the price has not moved since the last one of the same way: that one goes on
      if (m && m.ch > 0 === ch > 0 && was <= m.at) next = { ...m, on: true, ch: size > Math.abs(m.ch) ? ch : m.ch };
      else next = was < t ? { netuid, at: was, ch, on: true, by: t } : { netuid, at: t, ch, on: true, ...since };
    }
    else if (m && m.on) next = { ...m, on: false };
    if (next && next !== m) {
      by.set(netuid, next);
      changed = true;
    }
  }
  return changed ? sortMoves([...by.values()]) : moves;
}

/**
 * Whether a price at `then` stands for one window (`ms`) before `now`: at most a quarter of the window off. The
 * browser's rule too, so a page left with old prices never calls an hour and a half "1H".
 */
export function trendFits(ms: number, then: number | undefined, now: number): boolean {
  return then !== undefined && Math.abs(now - then - ms) <= ms / 4;
}

/**
 * Both windows' moves from the readings (any order, gaps allowed): each reading against the one closest to a window
 * before it. `registeredAt`: each listed subnet's registration block; a subnet without one is left out.
 */
export function trendMoves(readings: TrendReading[], registeredAt: ReadonlyMap<number, number>): TrendMoves {
  const byBlock = new Map(readings.map((r) => [r.block, r]));
  const rs = [...byBlock.values()].sort((a, b) => a.block - b.block);
  const maps = rs.map((r) => new Map(r.prices));
  const out = { h1: [], h4: [] } as TrendMoves;
  for (const span of TREND_SPANS) {
    let moves: TrendMove[] = [];
    // the reading closest to one window earlier moves forward with the readings
    let j = 0;
    for (let i = 1; i < rs.length; i++) {
      const want = rs[i].ts - span.ms;
      while (j + 1 < i && Math.abs(rs[j + 1].ts - want) <= Math.abs(rs[j].ts - want)) j++;
      if (!trendFits(span.ms, rs[j].ts, rs[i].ts)) continue;
      const changes: [number, number][] = [];
      for (const [netuid, reg] of registeredAt) {
        if (rs[j].block < reg) continue;
        const now = maps[i].get(netuid);
        const then = maps[j].get(netuid);
        if (now !== undefined && then !== undefined && now > 0 && then > 0) changes.push([netuid, priceChange(now, then)]);
      }
      const base = j;
      moves = stepTrend(moves, changes, rs[i].ts, undefined, (netuid, ch) => movedAt(maps[base].get(netuid)!, ch, rs.slice(base + 1, i).map((r, k) => [r.ts, maps[base + 1 + k].get(netuid)] as const)));
    }
    out[span.key] = moves;
  }
  return out;
}

/**
 * The moves on screen when the page's next copy arrives (`served`, whose newest reading is at `servedAt`): the server's,
 * a move both have with the earlier of its two times and the larger of its two sizes, and one the browser alone saw
 * after the server's newest reading. Any other move the server's readings do not have goes.
 */
export function mergeTrend(served: TrendMove[], servedAt: number, seen: TrendMove[]): TrendMove[] {
  const by = new Map(served.map((m) => [m.netuid, m]));
  for (const c of seen) {
    const s = by.get(c.netuid);
    // one move, seen by both: the earlier time, the larger size
    if (s && s.on && c.on && s.ch > 0 === c.ch > 0) by.set(c.netuid, { ...(c.at < s.at ? c : s), ch: Math.abs(c.ch) > Math.abs(s.ch) ? c.ch : s.ch });
    else if ((c.by ?? c.at) > servedAt) by.set(c.netuid, c);
  }
  return sortMoves([...by.values()]);
}

// ---------- words

/** When a move started: "Just now", "12 min ago", "3 h ago" (a move leaves the list after a day); "<12 min ago" when only
 * the reading before it is known (`from`). */
export function moveAge(at: number, now: number, from?: number): string {
  if (from !== undefined) {
    const most = Math.max(1, Math.ceil((now - from) / 60_000));
    return most < 60 ? `<${most} min ago` : `<${Math.ceil(most / 60)} h ago`;
  }
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return "Just now";
  return min < 60 ? `${min} min ago` : `${Math.floor(min / 60)} h ago`;
}

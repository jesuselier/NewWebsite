// The Terminal's activity feed (Jesus, Dec 28, 2026: "Take inspiration from pump fun, other terminals like FOMO for the
// custom terminal"): trades, moves over 5% in an hour, the day's whale moves and new subnets in one list, the newest on top. Pure.
import type { Trade } from "./tape.ts";
import type { TrendMove } from "./trending.ts";
import type { NewNet } from "./trendPage.ts";
import type { Move } from "./whales.ts";

export type Act =
  | { is: "trade"; key: string; at: number; n: number; buy: boolean; tao: number; /** The wallet's 32 bytes, hex. */ w: string; /** How many orders are in it, when more than one, and whether they went both ways (inRuns). */ times?: number; both?: true }
  | { is: "move"; key: string; at: number; n: number; ch: number }
  /** What a wallet added or sold over the past day, however many trades it took: `w` is its address, `at` when that day began. */
  | { is: "whale"; key: string; at: number; n: number; buy: boolean; tao: number; w: string }
  /** Tokens somebody locked (locks.ts): `w` is the wallet's 32 bytes, hex. */
  | { is: "lock"; key: string; at: number; n: number; tao: number; w: string }
  | { is: "new"; key: string; at: number; n: number };

/** One wallet's trades of one subnet, one way, this close together are one order. */
const ORDER_MS = 120_000;
/** A new subnet is news for this long. */
const DAY = 86_400_000;
const NEW_MS = 7 * DAY;

/** Orders split into many trades put together again: each at the time of its last trade. `trades`: the newest first. */
export function orders(trades: readonly Trade[]): Extract<Act, { is: "trade" }>[] {
  type Order = Extract<Act, { is: "trade" }>;
  const out: Order[] = [];
  /** Each running order, and its earliest trade so far. */
  const open = new Map<string, { o: Order; first: number }>();
  for (const t of trades) {
    const k = `${t.w}:${t.n}:${t.buy}`;
    const was = open.get(k);
    if (was && was.first - t.ts <= ORDER_MS) {
      was.o.tao += t.tao;
      was.first = t.ts;
      // named by its oldest trade, so the row stays one row while the order fills
      was.o.key = t.id;
    } else {
      const o: Order = { is: "trade", key: t.id, at: t.ts, n: t.n, buy: t.buy, tao: t.tao, w: t.w };
      open.set(k, { o, first: t.ts });
      out.push(o);
    }
  }
  return out;
}

/** One wallet's orders of one subnet are one run while no more than this lies between them. */
const RUN_MS = 3_600_000;
/** For the news: a wallet that buys and sells the same subnet back and forth is one line, not ten of them (Dec 31, 2026). `all`: the newest first. */
export function inRuns(all: readonly Extract<Act, { is: "trade" }>[]): Extract<Act, { is: "trade" }>[] {
  const out: Extract<Act, { is: "trade" }>[] = [];
  const open = new Map<string, { o: Extract<Act, { is: "trade" }>; first: number }>();
  for (const x of all) {
    const k = `${x.w}:${x.n}`;
    const was = open.get(k);
    if (was && was.first - x.at <= RUN_MS) {
      const { o } = was;
      o.tao += x.tao;
      o.times = (o.times ?? 1) + 1;
      if (x.buy !== o.buy) o.both = true;
      // named by its oldest order, as an order is by its oldest trade
      o.key = x.key;
      was.first = x.at;
    } else {
      const o = { ...x };
      open.set(k, { o, first: x.at });
      out.push(o);
    }
  }
  return out;
}

/** Everything that happened, the newest first. `min`: the least a trade is worth, in TAO, to be news; a followed wallet's (`mine`, hex) always is. */
export function activity({ trades, moves, whales, fresh, min, mine, now }: { trades: readonly Trade[]; moves: readonly TrendMove[]; /** `tao`: signed. */ whales: readonly { move: Move; tao: number }[]; fresh: readonly NewNet[]; min: number; mine: ReadonlySet<string>; now: number }): Act[] {
  return [
    ...orders(trades).filter((o) => o.tao >= min || mine.has(o.w)),
    ...moves.map((m): Act => ({ is: "move", key: `m${m.netuid}:${m.at}`, at: m.at, n: m.netuid, ch: m.ch })),
    ...whales.map(({ move: [w, n], tao }): Act => ({ is: "whale", key: `w${w}${n}`, at: now - DAY, n, buy: tao > 0, tao: Math.abs(tao), w })),
    ...fresh.filter((f) => now - f.at < NEW_MS).map((f): Act => ({ is: "new", key: `n${f.n}`, at: f.at, n: f.n })),
  ].sort((a, b) => b.at - a.at || (a.key < b.key ? 1 : -1));
}

/** "Now", "36s", "5m", "2h", "3d" */
export function since(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  if (s < 12) return "Now";
  if (s < 60) return `${Math.floor(s / 12) * 12}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return s < 172_800 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86_400)}d`;
}

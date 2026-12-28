// The members' Portfolio (Jesus, Dec 28, 2026: "We should have a portfolio tab to track your wallet performance. U can make
// it the first thing people see on swarm / With alerts on if things have happened to their bags, major moves"). Pure.
//
// What a wallet held in the past is read from the chain itself, by the member's own browser (portfolio/_components/past.ts),
// at as few moments as it takes: a wallet that signed nothing between two readings did not trade between them. Its worth
// at any time is what it held then at the price of then. A gain is what the prices did to what was held; tokens that
// came in or went out, staking rewards with them, are counted on their own and are no gain.
import type { SubCandle } from "./subnetCandles.ts";
import type { TermRow } from "./terminal.ts";
import type { TrendMove } from "./trending.ts";
import { MOVE_USD, type Move, type Who } from "./whales.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The same ranges and steps as the candles (subnetCandles.ts), whose prices these are. */
export const BAG_RANGES = [
  { key: "1d", label: "24 hours", short: "24H", span: DAY, step: HOUR },
  { key: "7d", label: "7 days", short: "7D", span: 7 * DAY, step: 4 * HOUR },
  { key: "30d", label: "30 days", short: "30D", span: 30 * DAY, step: 12 * HOUR },
  { key: "90d", label: "90 days", short: "90D", span: 90 * DAY, step: DAY },
] as const;
export type BagRange = (typeof BAG_RANGES)[number]["key"];
export const MOST_WALLETS = 5;
export const MOST_OWN = 30;

/** Tokens of a subnet; 0: TAO, staked or not. */
export type Holding = readonly [n: number, tokens: number];
/** One wallet at one moment. `x`: how many times it has signed something so far. */
export type Reading = { t: number; x: number; h: readonly Holding[] };

/** What the chain says a wallet has, as holdings: TAO first, then its subnets, the most tokens first. */
export const holdingsOf = (free: number, stakes: readonly Holding[]): Holding[] => {
  const tao = free + (stakes.find((s) => s[0] === 0)?.[1] ?? 0);
  return [...(tao > 0 ? [[0, tao] as const] : []), ...stakes.filter((s) => s[0] !== 0)];
};

/** Several wallets as one. */
export function addUp(lists: readonly (readonly Holding[])[]): Map<number, number> {
  const all = new Map<number, number>();
  for (const list of lists) for (const [n, x] of list) all.set(n, (all.get(n) ?? 0) + x);
  return all;
}

/** What a wallet held at `t`: between two readings in a straight line, outside them the nearest one. `readings`: oldest first. */
export function heldAt(readings: readonly Reading[], t: number): Holding[] {
  const i = readings.findIndex((r) => r.t >= t);
  if (i < 0) return [...(readings[readings.length - 1]?.h ?? [])];
  const b = readings[i];
  const a = readings[i - 1];
  if (!a || b.t === t) return [...b.h];
  const part = (t - a.t) / (b.t - a.t);
  const was = new Map(a.h);
  const is = new Map(b.h);
  return [...new Set([...was.keys(), ...is.keys()])].flatMap((n): Holding[] => {
    const x = (was.get(n) ?? 0) * (1 - part) + (is.get(n) ?? 0) * part;
    return x > 0 ? [[n, x]] : [];
  });
}

/** How much of a wallet is not what it was, as a share of its worth: 0.03 is 3%. `px`: each token's price in one unit. */
export function shifted(a: readonly Holding[], b: readonly Holding[], px: (n: number) => number): number {
  const was = new Map(a);
  const is = new Map(b);
  const worth = (m: Map<number, number>) => [...m].reduce((s, [n, x]) => s + x * px(n), 0);
  const most = Math.max(worth(was), worth(is));
  if (most <= 0) return 0;
  return [...new Set([...was.keys(), ...is.keys()])].reduce((s, n) => s + Math.abs((is.get(n) ?? 0) - (was.get(n) ?? 0)) * px(n), 0) / most;
}

/** A change this big between two readings is a trade or a transfer, not rewards. */
const TRADED = 0.03;
/** A reading this close to a range's start is at its start. */
const NEAR = 0.02;
/**
 * When to look at a wallet's past next, the moments that say the most first; none: the range is known well enough. Two
 * readings need nothing between them when the wallet signed nothing and holds the same; after a trade, the time between
 * them is halved until the trade is known to one step of the chart (a small one to an eighth of the range).
 */
export function nextReads(readings: readonly Reading[], from: number, now: number, step: number, px: (n: number) => number): number[] {
  const span = now - from;
  const first = readings.findLastIndex((r) => r.t <= from + span * NEAR);
  if (first < 0) return [from];
  const out: { t: number; by: number }[] = [];
  for (let i = first; i + 1 < readings.length; i++) {
    const [a, b] = [readings[i], readings[i + 1]];
    const gap = b.t - a.t;
    const by = shifted(a.h, b.h, px);
    if (gap > step * 1.1 && (by > TRADED || (a.x !== b.x && gap > span / 8))) out.push({ t: a.t + gap / 2, by });
  }
  return out.sort((x, y) => y.by - x.by).map((x) => x.t);
}

/** The moments a range is drawn at: its start, every step of the clock after it, and now. */
export function gridOf(from: number, now: number, step: number): number[] {
  const out = [from];
  for (let t = Math.floor(from / step) * step + step; t < now - step * 0.05; t += step) out.push(t);
  return [...out, now];
}

/** The price at `t` from candles of `step` ms: the open of the one that starts then, else the last close before. */
export function priceFrom(candles: readonly SubCandle[], step: number, t: number): number | null {
  if (!candles.length) return null;
  let last: SubCandle | null = null;
  for (const c of candles) {
    if (c[0] > t) break;
    last = c;
  }
  if (!last) return candles[0][1];
  return t < last[0] + step ? last[1] : last[4];
}

export type Worth = {
  /** What it was all worth at each moment, and what the prices had made or lost since the first. */
  worth: number[];
  made: number[];
  /** The whole range: the gain, the same in percent of what was held while it was held, and tokens in minus out, rewards with them. */
  gain: number;
  by: number | null;
  moved: number;
  /** Each token's own part. */
  each: Map<number, { gain: number; by: number | null }>;
};
/** `held`: what was held at each moment of `grid`; `price`: a token's price at one of them. All in one unit. */
export function worthOver(grid: readonly number[], held: readonly ReadonlyMap<number, number>[], price: (n: number, i: number) => number | null): Worth {
  const value = (i: number, at = i) => [...held[i]].reduce((s, [n, x]) => s + x * (price(n, at) ?? 0), 0);
  const worth = grid.map((_, i) => value(i));
  const made = [0];
  const each: Worth["each"] = new Map();
  let grown = 1;
  let known = false;
  for (let i = 0; i + 1 < grid.length; i++) {
    let step = 0;
    let base = 0;
    for (const [n, x] of held[i]) {
      const a = price(n, i);
      const b = price(n, i + 1);
      if (a === null || b === null || x <= 0) continue;
      const g = x * (b - a);
      step += g;
      base += x * a;
      const e = each.get(n) ?? { gain: 0, by: null };
      each.set(n, { gain: e.gain + g, by: a > 0 ? (1 + (e.by ?? 0)) * (b / a) - 1 : e.by });
    }
    made.push(made[i] + step);
    if (base > 0) {
      grown *= 1 + step / base;
      known = true;
    }
  }
  const gain = made[made.length - 1];
  return { worth, made, gain, by: known ? grown - 1 : null, moved: worth[worth.length - 1] - worth[0] - gain, each };
}

/** The best and the worst day of a range (its hours, for the last day), from what had been made at each moment. */
export function bestWorst(grid: readonly number[], made: readonly number[], per: number): { best: { t: number; by: number }; worst: { t: number; by: number } } | null {
  const days = new Map<number, number>();
  for (let i = 0; i + 1 < grid.length; i++) {
    const day = Math.floor(grid[i] / per) * per;
    days.set(day, (days.get(day) ?? 0) + made[i + 1] - made[i]);
  }
  const all = [...days].map(([t, by]) => ({ t, by })).sort((a, b) => b.by - a.by);
  return all.length > 1 ? { best: all[0], worst: all[all.length - 1] } : null;
}

// ---------- what happened to them

/** A day's change this big is a major move: a subnet's, and TAO's own, in dollars. */
export const DAY_MOVE = 0.1;
export const TAO_MOVE = 0.05;
export type News =
  | { is: "hour"; key: string; n: number; at: number; by: number; on: boolean }
  | { is: "day"; key: string; n: number; by: number }
  /** `usd`: signed. `w`: the wallet. */
  | { is: "whale"; key: string; n: number; usd: number; w: string; team: boolean }
  | { is: "risk"; key: string; n: number };
/**
 * Everything big that happened to the subnets in `ns` (0: TAO): moves over 5% in an hour, changes of 10% or more in a day
 * (TAO: 5%), wallets that added or sold over $100,000, and a high risk of removal. The newest first, then the biggest.
 * `key` stays the same for the same event, so what was seen, or sent, is known.
 */
export function newsOf({ ns, rows, moves, whales, who, tao, now }: {
  ns: ReadonlySet<number>;
  /** `usd`: its price now in dollars. */
  rows: readonly { r: Pick<TermRow, "n" | "was" | "marks">; usd: number | null }[];
  moves: readonly TrendMove[];
  /** The past day's moves, with their worth in dollars, signed. */
  whales: readonly { move: Move; usd: number }[];
  who: Readonly<Record<string, Pick<Who, "kind">>>;
  tao: { now: number | null; was: number | null };
  now: number;
}): News[] {
  const today = Math.floor(now / DAY);
  const day = (n: number, a: number | null | undefined, b: number | null, least: number): News[] => {
    const by = a && b ? b / a - 1 : 0;
    return Math.abs(by) >= least ? [{ is: "day", key: `d${n}:${today}:${by > 0 ? "u" : "d"}`, n, by }] : [];
  };
  const mine = rows.filter((x) => ns.has(x.r.n));
  return [
    ...moves.filter((m) => ns.has(m.netuid) && now - m.at < DAY).sort((a, b) => b.at - a.at).map((m): News => ({ is: "hour", key: `h${m.netuid}:${Math.floor(m.at / HOUR)}`, n: m.netuid, at: m.at, by: m.ch, on: m.on })),
    ...(ns.has(0) ? day(0, tao.was, tao.now, TAO_MOVE) : []),
    ...mine.flatMap((x) => day(x.r.n, x.r.was.usd[0], x.usd, DAY_MOVE)).sort((a, b) => Math.abs((b as { by: number }).by) - Math.abs((a as { by: number }).by)),
    ...whales.filter((x) => ns.has(x.move[1]) && Math.abs(x.usd) >= MOVE_USD * 0.9).sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd))
      .map(({ move: [w, n], usd }): News => ({ is: "whale", key: `w${w.slice(0, 12)}${n}:${today}`, n, usd, w, team: who[w]?.kind === "team" })),
    ...mine.filter((x) => x.r.marks?.[5]?.tone === "risk").map((x): News => ({ is: "risk", key: `r${x.r.n}`, n: x.r.n })),
  ];
}

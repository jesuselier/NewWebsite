// The members' Portfolio (Jesus, Dec 28, 2026: "We should have a portfolio tab to track your wallet performance. U can make
// it the first thing people see on swarm / With alerts on if things have happened to their bags, major moves"). Pure.
//
// What a wallet held in the past is read from the chain itself, by the member's own browser (portfolio/_components/past.ts),
// down to the block of every trade (walletBook.ts). Its worth at any time is what it held then at the price of then. A gain
// is what that worth did apart from what was put in or taken out: the prices, staking rewards, and what a trade cost.
import type { SubCandle } from "./subnetCandles.ts";
import type { TermRow } from "./terminal.ts";
import type { TrendMove } from "./trending.ts";
import { MOVE_USD, whaleBar, type Move, type Who } from "./whales.ts";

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
/** One wallet at one moment. `x`: how many times it has signed something so far. `f`: its TAO that is not staked. `o`: what its TAO on Root has earned and nobody has claimed yet, in TAO; it is not in `h`. */
export type Reading = { t: number; x: number; f?: number; o?: number; h: readonly Holding[] };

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

/** The price at `t` inside its candle: from its open to its close in a straight line. Null before the first one. */
export function priceIn(candles: readonly SubCandle[], step: number, t: number): number | null {
  if (!candles.length || t < candles[0][0]) return null;
  let last = candles[0];
  for (const c of candles) {
    if (c[0] > t) break;
    last = c;
  }
  return last[1] + (last[4] - last[1]) * Math.min(1, (t - last[0]) / step);
}

export type Worth = {
  /** What it was all worth at each moment, and what it had made or lost since the first. */
  worth: number[];
  made: number[];
  /** The whole range: the gain, the same over the most that was in it at once (what it began with and what came in), and what came in less what went out. */
  gain: number;
  by: number | null;
  moved: number;
  /** Each token's own part, over what it began with and what was put into it. */
  each: Map<number, { gain: number; by: number | null }>;
};
/** The tokens that never came to `least` TAO (a hundredth), nor to `part` of the whole (a thousandth): `px` their price in TAO, about. */
export function crumbsOf(held: readonly ReadonlyMap<number, number>[], px: (n: number) => number, least = 0.01, part = 1 / 1000): ReadonlySet<number> {
  const most = new Map<number, number>();
  let whole = 0;
  for (const h of held) {
    let sum = 0;
    for (const [n, x] of h) {
      const v = x * px(n);
      sum += v;
      if (v >= (most.get(n) ?? 0)) most.set(n, v);
    }
    whole = Math.max(whole, sum);
  }
  return new Set([...most].filter(([n, v]) => n !== 0 && v < least && v < whole * part).map(([n]) => n));
}
/**
 * `held`: what was held at each moment of `grid`; `price`: a token's price at one of them; `put`: what was put into each
 * token (more than 0) or taken out of it between one moment and the next (walletBook.ts putsOf), null where nobody knows:
 * there the prices alone count. All in one unit.
 */
export function worthOver(grid: readonly number[], held: readonly ReadonlyMap<number, number>[], price: (n: number, i: number) => number | null, put: readonly (ReadonlyMap<number, number> | null)[] = []): Worth {
  const worth = grid.map((_, i) => [...held[i]].reduce((s, [n, x]) => s + x * (price(n, i) ?? 0), 0));
  const made = [0];
  const each = new Map<number, { gain: number; base: number }>();
  let moved = 0;
  let most = worth[0];
  for (let i = 0; i + 1 < grid.length; i++) {
    const said = put[i] ?? null;
    let step = 0;
    let came = 0;
    // what was bought and sold again between the two is held at neither: what that made counts as well
    for (const n of new Set([...held[i].keys(), ...held[i + 1].keys(), ...(said?.keys() ?? [])])) {
      const [x, y] = [held[i].get(n) ?? 0, held[i + 1].get(n) ?? 0];
      const [a, b] = x || y ? [price(n, i), price(n, i + 1)] : [0, 0];
      if (a === null || b === null) continue;
      const grew = y * b - x * a;
      const gain = said ? grew - (said.get(n) ?? 0) : x * (b - a);
      step += gain;
      came += grew - gain;
      const e = each.get(n) ?? { gain: 0, base: x * a };
      each.set(n, { gain: e.gain + gain, base: e.base + Math.max(0, grew - gain) });
    }
    made.push(made[i] + step);
    moved += came;
    // a percentage that compounds each step said -84% beside a gain, once a wallet with next to nothing in it had been filled
    most = Math.max(most, worth[0] + moved);
  }
  return { worth, made, gain: made[made.length - 1], by: most > 0 ? made[made.length - 1] / most : null, moved, each: new Map([...each].map(([n, e]) => [n, { gain: e.gain, by: e.base > 0 ? e.gain / e.base : null }])) };
}

/** The best and the worst day of a range (its hours, for the last day), from what had been made at each moment. `worth`: what was held then; a day with nothing in the wallet is neither. */
export function bestWorst(grid: readonly number[], { made, worth }: Pick<Worth, "made" | "worth">, per: number): { best: { t: number; by: number }; worst: { t: number; by: number } } | null {
  const days = new Map<number, number>();
  for (let i = 0; i + 1 < grid.length; i++) {
    if (!(worth[i] > 0 || worth[i + 1] > 0)) continue;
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
 * (TAO: 5%), wallets that added or sold over $100,000 (more on the biggest subnets: whales.ts whaleBar), and a high risk of removal. The newest first, then the biggest.
 * `key` stays the same for the same event, so what was seen, or sent, is known.
 */
export function newsOf({ ns, rows, moves, whales, who, tao, now }: {
  ns: ReadonlySet<number>;
  /** `usd`: its price now in dollars. */
  rows: readonly { r: Pick<TermRow, "n" | "was" | "marks" | "pool">; usd: number | null }[];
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
  const bar = new Map(mine.map((x) => [x.r.n, whaleBar(x.r.pool) * (tao.now ?? 0)]));
  return [
    ...moves.filter((m) => ns.has(m.netuid) && now - m.at < DAY).sort((a, b) => b.at - a.at).map((m): News => ({ is: "hour", key: `h${m.netuid}:${Math.floor(m.at / HOUR)}`, n: m.netuid, at: m.at, by: m.ch, on: m.on })),
    ...(ns.has(0) ? day(0, tao.was, tao.now, TAO_MOVE) : []),
    ...mine.flatMap((x) => day(x.r.n, x.r.was.usd[0], x.usd, DAY_MOVE)).sort((a, b) => Math.abs((b as { by: number }).by) - Math.abs((a as { by: number }).by)),
    ...whales.filter((x) => ns.has(x.move[1]) && Math.abs(x.usd) >= Math.max(MOVE_USD * 0.9, bar.get(x.move[1]) ?? 0)).sort((a, b) => Math.abs(b.usd) - Math.abs(a.usd))
      .map(({ move: [w, n], usd }): News => ({ is: "whale", key: `w${w.slice(0, 12)}${n}:${today}`, n, usd, w, team: who[w]?.kind === "team" })),
    ...mine.filter((x) => x.r.marks?.[5]?.tone === "risk").map((x): News => ({ is: "risk", key: `r${x.r.n}`, n: x.r.n })),
  ];
}

// ---------- the same, as notifications (lib/hub/bagAlerts.ts sends them)

/** What was told: how big it was then, and when it was last still so. */
export type BagsTold = Readonly<Record<string, readonly [size: number, seen: number]>>;
/** Gone for this long, the same thing is news again. */
const FORGET_MS = 12 * HOUR;
/** A move this old is not news for a phone any more. */
const LATE_MS = 2 * HOUR;
const sizeOf = (x: News): number => (x.is === "whale" ? Math.abs(x.usd) : x.is === "risk" ? 1 : Math.abs(x.by));
/** The same event whatever day it is: an alert must not come twice because midnight passed. */
const eventOf = (x: News): string => (x.is === "day" ? `d${x.n}${x.by > 0 ? "u" : "d"}` : x.is === "whale" ? `${x.key.split(":")[0]}${x.usd > 0 ? "u" : "d"}` : x.key);
/** What nobody was told yet, or has at least doubled since; and what to remember. */
export function freshNews(news: readonly News[], told: BagsTold, now: number): { fresh: News[]; told: BagsTold } {
  const next: Record<string, readonly [number, number]> = Object.fromEntries(Object.entries(told).filter(([, t]) => now - t[1] < FORGET_MS));
  const fresh = news.filter((x) => {
    const [key, size, last] = [eventOf(x), sizeOf(x), next[eventOf(x)]];
    const is = !last || size >= last[0] * 2;
    next[key] = [is ? size : last[0], now];
    return is && !(x.is === "hour" && now - x.at > LATE_MS);
  });
  return { fresh, told: next };
}

export type Note = { title: string; body: string; tag: string; url: string };
/** One notification about all of it, in few words; null: nothing. `name`: a subnet's; `money`: dollars, short; `page`: the
    address of one that is only starred, null for one that is held. */
export function noteOf(news: readonly News[], name: (n: number) => string, money: (usd: number) => string, page: (n: number) => string | null = () => null): Note | null {
  // an hour's jump says more than the day it is part of
  const jumps = new Set(news.flatMap((x) => (x.is === "hour" ? [x.n] : [])));
  const list = news.filter((x) => !(x.is === "day" && jumps.has(x.n)));
  if (!list.length) return null;
  const pct = (by: number) => `${by > 0 ? "up" : "down"} ${Math.abs(by * 100).toFixed(Math.abs(by) < 0.1 ? 1 : 0)}%`;
  const say = (x: News): string =>
    x.is === "hour" ? `${name(x.n)} ${pct(x.by)} in an hour`
    : x.is === "day" ? `${name(x.n)} ${pct(x.by)} in 24 hours`
    : x.is === "whale" ? (x.team ? `${name(x.n)} team ${x.usd > 0 ? "added" : "moved out"} ${money(Math.abs(x.usd))}` : `A whale ${x.usd > 0 ? "bought" : "sold"} ${money(Math.abs(x.usd))} of ${name(x.n)}`)
    : `${name(x.n)} could be removed from Bittensor`;
  const tag = eventOf(list[0]);
  const star = page(list[0].n);
  if (list.length === 1) return { title: say(list[0]), body: star ? "It is on your watchlist." : "You hold it. Tap to see your Portfolio.", tag, url: star ?? "/portfolio" };
  const stars = list.some((x) => page(x.n) !== null);
  return { title: `${list.length} alerts on ${stars ? "your coins" : "what you hold"}`, body: [...list.slice(0, 4).map(say), ...(list.length > 4 ? [`and ${list.length - 4} more`] : [])].join("\n"), tag, url: stars ? "/terminal" : "/portfolio" };
}

/** What a trade is in the chart's unit. `gain`: what a sale made. `up`: what a buy is up or down by now, and what it cost. */
export type Done = { n: number; buy: boolean; t: number; tokens: number; worth: number | null; gain: number | null; up: { gain: number; cost: number } | null };
/** The trades behind one circle on a chart (a coin's buys, or its sells) as its card says them: together, at the price they came to, and no gain where that of one of them is not known. */
export function atMark<T extends Done>(on: readonly T[]): { last: T; times: number; /** What it all came to. */ worth: number | null; price: number | null; gain: number | null; by: number | null } {
  const last = on.reduce((a, d) => (d.t > a.t ? d : a));
  const sum = (f: (d: T) => number | null): number | null => on.reduce<number | null>((s, d) => (s === null || f(d) === null ? null : s + f(d)!), 0);
  const worth = sum((d) => d.worth);
  const gain = sum((d) => (d.buy ? (d.up?.gain ?? null) : d.gain));
  const cost = last.buy ? sum((d) => d.up?.cost ?? null) : worth === null || gain === null ? null : worth - gain;
  return { last, times: on.length, worth, price: worth === null ? null : worth / on.reduce((s, d) => s + d.tokens, 0), gain, by: gain !== null && cost !== null && cost > 0 ? gain / cost : null };
}

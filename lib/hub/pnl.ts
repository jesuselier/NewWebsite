// A trade as a picture (Jesus, Jan 1, 2027: "can you add pnl cards for trades that we make entry and exits"): what it
// bought at, what it sold at, and how much that made. Pure: the picture itself is drawn in the member's own browser
// (portfolio/_components/pnlArt.ts), from trades that browser read, and none of it is sent anywhere.

import { num, signedPct, usdPrice } from "./format.ts";

/** What a card can look like: Swarm's honeycomb with the price lit in it, or one of the pictures made for it over the price (Jesus, Jan 1, 2027: "Have a cool set of images about Bittensor TAO generated for the pnl cards"; public/swarm/pnl). They are black and white, and the card lights them green or red. */
export const LOOKS = [
  { key: "hive", label: "Honeycomb" },
  { key: "monolith", label: "Monolith" },
  { key: "coin", label: "Coin" },
  { key: "bee", label: "Bee" },
  { key: "mind", label: "Mind" },
  { key: "bull", label: "Bull" },
] as const;
export type Look = (typeof LOOKS)[number]["key"];
/** A file never changes under its folder: a new picture is a new folder (next.config.ts lets browsers keep them a year). */
export const artSrc = (look: Look, small = false): string => `/swarm/pnl/v1/${look}${small ? "-s" : ""}.webp`;
/** Until the member picks one, each trade has its own, and always the same. A loss has no bull. */
export function lookOf({ n, to, open, by }: Pick<Deal, "n" | "to" | "open" | "by">): Look {
  const fit = LOOKS.filter((l) => l.key !== "hive" && (by >= 0 || l.key !== "bull"));
  return fit[(n + (open ? 0 : Math.floor(to / 60_000))) % fit.length].key;
}

export type Mark = { t: number; p: number; buy: boolean };
/** One sale, or what is still held of a subnet, in the chosen unit. `by`: over what it cost, staking rewards included. */
export type Deal = { n: number; name: string; logo: string | null; open: boolean; unit: "usd" | "tao"; by: number; gain: number; entry: number; exit: number; from: number; to: number; marks: readonly Mark[] };
export type Spot = readonly [t: number, p: number];

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const some = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
/** "42 min", "5 hours", "16 days". */
export function heldFor(ms: number): string {
  const x = Math.max(0, ms);
  return x < HOUR ? `${Math.max(1, Math.round(x / MIN))} min` : x < 2 * DAY ? some(Math.round(x / HOUR), "hour") : some(Math.round(x / DAY), "day");
}

/** As every row says it (bits.tsx Pct). */
export const pctWords = (by: number): string => (Math.abs(by) < 0.0005 ? "0.0%" : signedPct(by, Math.abs(by) >= 1 ? 0 : 1));
/** Of a cheap one three digits are said, never "0.0000". */
export const costs = (x: number, unit: "usd" | "tao"): string => (unit === "usd" ? usdPrice(x) : `${num(x, x > 0 && x < 0.01 ? Math.min(9, Math.ceil(-Math.log10(x)) + 2) : 4)} TAO`);

/** What the rewards added to the profit: the price alone doesn't come to it. Null where there is nothing to say. */
export function stakingPart({ by, entry, exit }: Pick<Deal, "by" | "entry" | "exit">): number | null {
  const more = by - (exit / entry - 1);
  return more >= 0.005 ? more : null;
}

const STEPS = 96;
/** The price from the entry to the exit, through every trade between them. `priceAt`: null where it isn't known. */
export function lineOf({ from, to, marks, exit }: Pick<Deal, "from" | "to" | "marks" | "exit">, priceAt: (t: number) => number | null): Spot[] {
  const span = to - from;
  const between = span > 0 ? Array.from({ length: STEPS - 1 }, (_, i) => from + (span * (i + 1)) / STEPS) : [];
  const near = span / STEPS / 2;
  const spots = between.flatMap((t): Spot[] => {
    // a trade says the price of its moment itself
    if (marks.some((m) => Math.abs(m.t - t) < near)) return [];
    const p = priceAt(t);
    return p !== null && p > 0 ? [[t, p]] : [];
  });
  const first = marks.some((m) => m.t <= from) ? null : priceAt(from);
  return [...(first ? [[from, first] as const] : []), ...spots, ...marks.filter((m) => m.t >= from && m.t < to).map((m): Spot => [m.t, m.p]), [to, exit] as const].sort((a, b) => a[0] - b[0]);
}

/** The line's height at a moment. */
export function heightAt(line: readonly Spot[], t: number): number {
  const i = line.findIndex((s) => s[0] >= t);
  if (i < 0) return line[line.length - 1][1];
  if (i === 0) return line[0][1];
  const [a, b] = [line[i - 1], line[i]];
  return b[0] === a[0] ? b[1] : a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
}

/** The marks there is room for: the first buy and the last trade always, of the others none that would stand on one already there. `x`: where a moment is; `room`: how far apart two stand. */
export function marksFor(marks: readonly Mark[], x: (t: number) => number, room: number): Mark[] {
  const all = [...marks].sort((a, b) => a.t - b.t);
  const kept: Mark[] = [];
  for (const m of [all[0], all[all.length - 1], ...all.slice(1, -1)]) if (m && !kept.some((k) => k === m || Math.abs(x(k.t) - x(m.t)) < room)) kept.push(m);
  return kept.sort((a, b) => a.t - b.t);
}

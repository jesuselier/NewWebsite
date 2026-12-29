// joinswarm.ai/trending for members (Jesus, Dec 28, 2026: "You know how pump fun has a new pairs screen? Or like a trending
// tab? ... trending is based on market moves above 5% in an hour in TAO & new pairs is like new subnets registered so people
// can quickly see them"): the subnets moving now, those that did earlier in the day, and the newest subnets. The rule of a
// move is the hub's (trending.ts); the readings are sources-subnet-pages.ts getTrendPage. Pure.
import type { TapeCodes } from "./tape.ts";
import type { TermRow } from "./terminal.ts";
import { TREND_MIN, type TrendMove } from "./trending.ts";

/** `day`: the last 24 hours in candles of one hour (subnetCandles.ts dayShape). No price: nobody can trade it yet. */
export type TrendRow = Pick<TermRow, "n" | "name" | "slug" | "logo" | "tag" | "px" | "cap" | "vol" | "busy" | "side" | "in1" | "was" | "hour" | "score" | "verdict" | "why"> & { day: string };
/** A new subnet: when it was registered, and its price in TAO when trading opened (null: not known, or not open yet). */
export type NewNet = { n: number; at: number; from: number | null };
export type TrendPage = {
  at: number;
  taoUsd: number | null;
  taoHour: (number | null)[];
  /** The newest reading behind `moves`: a later move was seen by the browser. */
  readAt: number;
  rows: TrendRow[];
  moves: TrendMove[];
  fresh: NewNet[];
  /** Known, and without a row: an older subnet nobody can trade. Any other one the chain names is new. */
  shut: number[];
};
/** What the page is sent (sources-desk.ts): with it, how the live trades are told from the chain's other events; null: not known. */
export type TrendDeskPage = TrendPage & { codes: TapeCodes | null };

const DAY = 86_400_000;
/** A subnet is new for this long; the list is never shorter than NEW_LEAST. */
export const NEW_DAYS = 30;
export const NEW_LEAST = 10;

/** The newest subnets, the last registered first. */
export function newest(all: readonly { n: number; at: number }[], now: number): { n: number; at: number }[] {
  const by = all.filter((x) => x.n > 0 && x.at > 0).sort((a, b) => b.at - a.at || b.n - a.n);
  return by.filter((x, i) => i < NEW_LEAST || now - x.at < NEW_DAYS * DAY);
}

export type Moving = { m: TrendMove; ch: number };
/** What moves over 5% in the hour up to now, and what did so earlier in the day, each the newest move first. `hour`: a
 * subnet's change over the past hour; null: not known, the move then stands as it was read. */
export function byTime(moves: readonly TrendMove[], hour: (n: number) => number | null): { now: Moving[]; before: Moving[] } {
  const now: Moving[] = [];
  const before: Moving[] = [];
  for (const m of moves) {
    const ch = hour(m.netuid) ?? (m.on ? m.ch : 0);
    if (m.on && Math.abs(ch) > TREND_MIN) now.push({ m, ch });
    else before.push({ m, ch: m.ch });
  }
  return { now, before };
}

/** Registered since the page was made: the chain has a price for them and the page has never heard of them. */
export function justIn(ids: Iterable<number>, page: Pick<TrendPage, "rows" | "shut">): number[] {
  const known = new Set([0, ...page.shut, ...page.rows.map((r) => r.n)]);
  return [...ids].filter((n) => !known.has(n)).sort((a, b) => b - a);
}

/** "5 minutes old", "22 hours old", "3 days old" */
export function ageOf(at: number, now: number): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  const of = (x: number, word: string) => `${x} ${word}${x === 1 ? "" : "s"} old`;
  if (min < 1) return "Just registered";
  if (min < 60) return of(min, "minute");
  return min < 48 * 60 ? of(Math.floor(min / 60), "hour") : of(Math.floor(min / 1440), "day");
}

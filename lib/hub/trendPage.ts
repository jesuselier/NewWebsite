// joinswarm.ai/trending for members (Jesus, Dec 28, 2026: "You know how pump fun has a new pairs screen? Or like a trending
// tab? ... trending is based on market moves above 5% in an hour in TAO & new pairs is like new subnets registered so people
// can quickly see them"): the subnets moving now, those that did earlier in the day, and the newest subnets. The rule of a
// move is the hub's (trending.ts); the readings are sources-subnet-pages.ts getTrendPage. Pure.
import { THIN } from "./holdScore.ts";
import { lowVolume } from "./marketDay.ts";
import type { TapeCodes } from "./tape.ts";
import type { TermRow } from "./terminal.ts";
import { TREND_MIN, type TrendMove } from "./trending.ts";

/**
 * `day`: the last 24 hours in candles of one hour (subnetCandles.ts dayShape), in TAO as the moves are. `dayUsd`: in
 * dollars, for where the change beside it is in dollars; in candles of three hours, but for the newest, which have a
 * list as big as the moves'. No price: nobody can trade it yet.
 */
export type TrendRow = Pick<TermRow, "n" | "name" | "slug" | "logo" | "tag" | "px" | "cap" | "vol" | "busy" | "side" | "in1" | "was" | "hour" | "score" | "verdict" | "why"> & { day: string; dayUsd?: string };
/** A new subnet: when it was registered, and its price when trading opened, in TAO and in dollars (null: not known, or not open yet). */
export type NewNet = { n: number; at: number; from: number | null; usd: number | null };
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

/** Hardly anybody trades it, or its pool is tiny (its row says Thin market): a small trade moves it. One whose volume is
 * not known is none. */
export const thinMarket = (r: Pick<TrendRow, "vol" | "why">, taoUsd: number | null): boolean => lowVolume(r.vol, taoUsd) === true || r.why === THIN;
/** The one Trending, on its page and on the Terminal (Jesus, Jan 2, 2027: "why is trending different from big moves": the
 * page left the thin markets out and the Terminal did not): the moves of what people trade, then those of the thin markets
 * under a name of their own, each the newest on top. By the page's numbers and its TAO price, so that two lists made of
 * the same page never differ. */
export function trendLists(page: Pick<TrendPage, "rows" | "taoUsd">, moves: readonly TrendMove[]): { traded: TrendMove[]; thin: TrendMove[] } {
  const by = new Map(page.rows.map((r) => [r.n, r]));
  const known = moves.filter((m) => by.has(m.netuid));
  const thin = (m: TrendMove) => thinMarket(by.get(m.netuid)!, page.taoUsd);
  return { traded: known.filter((m) => !thin(m)), thin: known.filter(thin) };
}

export type Moving = { m: TrendMove; ch: number };
/** The day's moves in one list, the newest on top (Jesus, Dec 29, 2026: "Should just be trending"), each with its change
 * over the past hour while it goes on, and the biggest it reached once it is over. `hour`: a subnet's change over the past
 * hour; null: not known, the move then stands as it was read. */
export function moving(moves: readonly TrendMove[], hour: (n: number) => number | null): Moving[] {
  return moves.map((m) => {
    const ch = m.on ? hour(m.netuid) : null;
    return { m, ch: ch !== null && Math.abs(ch) > TREND_MIN ? ch : m.ch };
  });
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

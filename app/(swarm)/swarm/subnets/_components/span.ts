"use client";

import { keptList } from "../../_member/kept";

// The time frame of each kind of chart, as it was picked last (Jesus, Jan 1, 2027: "I'm not a fan of it switching to
// different time frames on my charts"): kept in this browser, for the next one of its kind that opens. The Terminal's
// chart keeps its own with its tile (lib/hub/terminal.ts TileState). The server and the first render show `first`.
const word = (x: unknown): x is string => typeof x === "string" && x.length < 8;
const kept = {
  /** A subnet's candles: its page, its window, the Hub's row. */
  net: keptList("swarm-span-net", word, 1),
  /** The same in the Terminal's rating tile, a look over the long term. */
  tile: keptList("swarm-span-tile", word, 1),
  coin: keptList("swarm-span-coin", word, 1),
  btc: keptList("swarm-span-btc", word, 1),
  tao: keptList("swarm-span-tao", word, 1),
  hubTao: keptList("swarm-span-hub-tao", word, 1),
  vvv: keptList("swarm-span-vvv", word, 1),
  /** The Hub's Sum of subnet prices. */
  sum: keptList("swarm-span-sum", word, 1),
  /** Somebody else's wallet; the member's own is the Portfolio's (portfolio/_components/store.ts). */
  whale: keptList("swarm-span-whale", word, 1),
};

/** What was picked last where this chart has it, else what it opens with; a chart that lacks it leaves the choice as it is. */
export function spanOf<K extends string>(was: string | undefined, first: K, has: readonly K[]): K {
  return has.find((k) => k === was) ?? (has.includes(first) ? first : (has[0] ?? first));
}
export function useSpan<K extends string>(of: keyof typeof kept, first: K, has: readonly K[]): [K, (next: K) => void] {
  const was = kept[of].use()?.[0];
  return [spanOf(was, first, has), (next) => kept[of].put([next])];
}

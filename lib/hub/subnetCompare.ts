// Two subnets side by side (Dec 27, 2026, joinswarm.ai/subnets/51-vs-64): the same readings their own pages show, one
// row a question, with both answers and how big each is next to the other. Pure: worked out on the server. No row says
// which one is better; a bar only says which number is bigger.
import type { Fact, Words } from "./subnetFacts.ts";
import type { Unit } from "./subnetView.ts";

/** One answer: its words, and its size for the bar (null: words only). */
export type Cell = { w: Words; x: number | null };
export type Row = { label: string; note?: string; a: Cell | null; b: Cell | null; /** Plus and minus wear up and down. */ signed?: boolean };
/** Price moves come in both units, as a coin's own price moves too. */
export type Moves = Record<Unit, { label: string; a: number | null; b: number | null }[]>;

type Side = {
  tiles: readonly { label: string; tao?: number; text?: string; size?: number }[];
  facts: readonly Fact[];
};

/** The page's tiles, in the order shown: each label is the tile's own. */
const TILES = ["Market size", "Traded in 24 hours", "Wallets holding it", "Share of new TAO", "Cost to buy $1,000", "Bets against it"] as const;
const FACTS: readonly { key: Fact["key"]; label: string; note: string; signed?: boolean }[] = [
  { key: "team", label: "Team's tokens locked", note: "Locked tokens can't be sold" },
  { key: "holders", label: "Price drop if the biggest outside wallet sold", note: "The biggest wallet that isn't the team's" },
  { key: "flow", label: "Money in or out this week", note: "Put in minus taken out", signed: true },
  { key: "new", label: "New tokens made a day", note: "Worth at today's price" },
  { key: "miners", label: "Miner rewards going to one wallet", note: "The top wallet's share in the latest round" },
  { key: "removal", label: "Subnets that would be removed first", note: "Bittensor removes the cheapest to make room" },
];

export function compareRows(a: Side, b: Side): { size: Row[]; know: Row[] } {
  const tile = (s: Side, label: string): Cell | null => {
    const t = s.tiles.find((x) => x.label === label);
    if (!t) return null;
    return t.tao !== undefined ? { w: [{ tao: t.tao }], x: t.tao } : { w: [t.text ?? ""], x: t.size ?? null };
  };
  const fact = (s: Side, key: Fact["key"]): Cell | null => s.facts.find((f) => f.key === key)?.cell ?? null;
  const any = (r: Row) => r.a !== null || r.b !== null;
  return {
    size: TILES.map((label): Row => ({ label, a: tile(a, label), b: tile(b, label) })).filter(any),
    know: FACTS.map(({ key, label, note, signed }): Row => ({ label, note, signed, a: fact(a, key), b: fact(b, key) })).filter(any),
  };
}

/** Each side's bar, as a part of the longer one (0 to 1); null: nothing to draw. */
export function barsOf(a: number | null, b: number | null): [number | null, number | null] {
  const most = Math.max(Math.abs(a ?? 0), Math.abs(b ?? 0));
  const part = (x: number | null) => (x === null || most === 0 ? null : Math.abs(x) / most);
  return [part(a), part(b)];
}

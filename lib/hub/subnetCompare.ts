// Two subnets side by side (Dec 27, 2026, joinswarm.ai/subnets/51-vs-64): the same readings their own pages show, one
// row a question, with both answers and how big each is next to the other. Pure: worked out on the server. An answer
// wears the colour it has on its own page; a bar only says which number is bigger.
import type { Fact, Tone, Words } from "./subnetFacts.ts";
import type { Unit } from "./subnetView.ts";

/** One answer: its words, its size for the bar (null: words only), and its colour, when it has a good or bad side. */
export type Cell = { w: Words; x: number | null; tone?: Tone };
export type Row = { label: string; a: Cell | null; b: Cell | null; /** Plus and minus wear up and down. */ signed?: boolean };
/** Price moves come in both units, as a coin's own price moves too. */
export type Moves = Record<Unit, { label: string; a: number | null; b: number | null }[]>;

type Side = {
  tiles: readonly { label: string; tao?: number; text?: string; size?: number }[];
  facts: readonly Fact[];
  /** How its price moved in 90 days, as its score reads it. */
  price?: Cell | null;
};

/** The page's tiles, in the order shown: each label is the tile's own. */
const TILES = ["Market cap", "24h volume", "Holders", "Emissions", "Shorts"] as const;
const FACTS: readonly { key: Fact["key"] | "price"; label: string }[] = [
  { key: "revenue", label: "Revenue a year" },
  { key: "price", label: "90-day price" },
  { key: "inflation", label: "Inflation a year" },
  { key: "team", label: "Team tokens locked" },
  { key: "holders", label: "If biggest wallet sells" },
  { key: "flow", label: "Token inflows this week" },
  { key: "miners", label: "Top miner's share" },
  { key: "removal", label: "Removal risk" },
];

export function compareRows(a: Side, b: Side): { size: Row[]; know: Row[] } {
  const tile = (s: Side, label: string): Cell | null => {
    const t = s.tiles.find((x) => x.label === label);
    if (!t) return null;
    return t.tao !== undefined ? { w: [{ tao: t.tao }], x: t.tao } : { w: [t.text ?? ""], x: t.size ?? null };
  };
  const fact = (s: Side, key: Fact["key"] | "price"): Cell | null => {
    if (key === "price") return s.price ?? null;
    const f = s.facts.find((x) => x.key === key);
    return f ? { w: f.value, x: f.size, ...(f.tone ? { tone: f.tone } : {}) } : null;
  };
  const any = (r: Row) => r.a !== null || r.b !== null;
  return {
    size: TILES.map((label): Row => ({ label, a: tile(a, label), b: tile(b, label) })).filter(any),
    know: FACTS.map(({ key, label }): Row => ({ label, a: fact(a, key), b: fact(b, key) })).filter(any),
  };
}

/** Each side's bar, as a part of the longer one (0 to 1); null: nothing to draw. */
export function barsOf(a: number | null, b: number | null): [number | null, number | null] {
  const most = Math.max(Math.abs(a ?? 0), Math.abs(b ?? 0));
  const part = (x: number | null) => (x === null || most === 0 ? null : Math.abs(x) / most);
  return [part(a), part(b)];
}

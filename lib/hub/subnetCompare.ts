// Two subnets side by side (Dec 27, 2026, joinswarm.ai/subnets/51-vs-64): the same readings their own pages show, one
// row a question, with both answers. Pure: worked out on the server. A reading wears the bar it has on its own page; a plain
// number's bar only says which is bigger. A row knows which way is good, so the answer that is ahead gets a check mark (his
// words, Dec 28: "a little checkmark with it highlighted if it beats the other subnets in that metric").
import { levelOf, SCORE_PARTS, type ScoreCard } from "./holdScore.ts";
import { NOTES } from "./labelNotes.ts";
import type { Fact, Tone, Words } from "./subnetFacts.ts";
import type { Unit } from "./subnetView.ts";

/** One answer: its words, its size (null: words only), and, when it has a good or bad side, its colour and its bar of five. */
export type Cell = { w: Words; x: number | null; tone?: Tone; level?: number | null; /** It goes with the subnet's price. */ grows?: true };
/** `more`: 1 when more is better, -1 when less is; left out: neither. `signed`: plus and minus wear up and down. `hot`: its
    risk is a red flag, so the words are red too, and two of them are never ahead of each other. */
export type Row = { label: string; /** What it means, behind a tap. */ note?: string; more?: 1 | -1; a: Cell | null; b: Cell | null; signed?: boolean; hot?: true };
/** Price moves come in both units, as a coin's own price moves too. */
export type Moves = Record<Unit, { label: string; a: number | null; b: number | null }[]>;

type Side = {
  tiles: readonly { label: string; tao?: number; grows?: true; text?: string; size?: number }[];
  facts: readonly Fact[];
  /** Its score's readings: the 90-day price, and every bar. */
  score?: ScoreCard | null;
};

/** The page's tiles, in the order shown: each label is the tile's own. */
const TILES: readonly { label: string; more?: 1; note: string }[] = [
  { label: "Market cap", more: 1, note: NOTES.cap },
  { label: "Volume 24H", more: 1, note: "Everything bought and sold in the past day." },
  { label: "Holders", more: 1, note: "Wallets with at least one token." },
  { label: "Emissions", more: 1, note: "Its share of the new TAO Bittensor makes for all subnets." },
  { label: "Shorts", note: "What is bet on its price going down." },
];
const FACTS: readonly { key: Fact["key"] | "price"; label: string; more: 1 | -1; hot?: true }[] = [
  { key: "revenue", label: "Revenue a year", more: 1 },
  { key: "price", label: "90-day price", more: 1 },
  { key: "inflation", label: "Inflation a year", more: -1 },
  { key: "team", label: "Team tokens locked", more: 1 },
  { key: "holders", label: "If biggest whale sells", more: -1 },
  { key: "posts", label: "Social score", more: 1, hot: true },
  { key: "code", label: "Code updates", more: -1 },
  { key: "flow", label: "Token inflows this week", more: 1 },
  { key: "pool", label: "Pool liquidity a year", more: 1 },
  { key: "miners", label: "Top miner's share", more: -1 },
  { key: "removal", label: "Removal risk", more: 1 },
];

/** The one row that is no part of the score. */
const MINERS = "Miners do the subnet's work. The more of them share the pay, the better.";

export function compareRows(a: Side, b: Side): { size: Row[]; know: Row[] } {
  const tile = (s: Side, label: string): Cell | null => {
    const t = s.tiles.find((x) => x.label === label);
    if (!t) return null;
    return t.tao !== undefined ? { w: [{ tao: t.tao }], x: t.tao, ...(t.grows ? { grows: t.grows } : {}) } : { w: [t.text ?? ""], x: t.size ?? null };
  };
  const fact = (s: Side, key: Fact["key"] | "price"): Cell | null => {
    const part = s.score?.parts.find((x) => x.key === key);
    if (key === "price") return part?.tone ? { w: part.w, x: part.x, tone: part.tone, level: part.level } : null;
    const f = s.facts.find((x) => x.key === key);
    if (!f) return null;
    // one that can't be removed yet is as safe as the last in line
    const x = key === "removal" ? (f.rank ?? 1) : f.size;
    return { w: f.value, x, ...(f.tone ? { tone: f.tone, level: part?.level ?? levelOf(f.tone, key === "miners" && x !== null ? 1 - x : null) } : {}) };
  };
  const any = (r: Row) => r.a !== null || r.b !== null;
  // one wallet that collects for many people is a plain fact: it can't be ahead or behind, so the row is left out
  const even = (r: Row) => r.label !== "Top miner's share" || !r.a || !r.b || Boolean(r.a.tone && r.b.tone);
  return {
    size: TILES.map(({ label, more, note }): Row => ({ label, note, ...(more ? { more } : {}), a: tile(a, label), b: tile(b, label) })).filter(any),
    know: FACTS.map(({ key, label, more, hot }): Row => ({ label, note: SCORE_PARTS.find((p) => p.key === key)?.rule ?? MINERS, more, a: fact(a, key), b: fact(b, key), ...(hot ? { hot } : {}) })).filter(any).filter(even),
  };
}

/** An answer at the subnet's price now, `by` times what it was when the page was made; only the ones that go with it change. */
export const grown = (c: Cell | null, by: number): Cell | null => (c?.grows && c.x !== null ? { ...c, w: [{ tao: c.x * by }], x: c.x * by } : c);

/** Which answer is ahead; null: neither, or one of them is not known. `say`: two answers that read the same are even. */
export function aheadOf(r: Row, say: (w: Words) => string): "a" | "b" | null {
  const [x, y] = [r.a?.x ?? null, r.b?.x ?? null];
  if (!r.more || x === null || y === null || x === y || say(r.a!.w) === say(r.b!.w)) return null;
  if (r.hot && r.a!.tone === "risk" && r.b!.tone === "risk") return null;
  return (x > y) === (r.more === 1) ? "a" : "b";
}

/** Each side's bar, as a part of the longer one (0 to 1); null: nothing to draw. */
export function barsOf(a: number | null, b: number | null): [number | null, number | null] {
  const most = Math.max(Math.abs(a ?? 0), Math.abs(b ?? 0));
  const part = (x: number | null) => (x === null || most === 0 ? null : Math.abs(x) / most);
  return [part(a), part(b)];
}

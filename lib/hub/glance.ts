// The subnets at a glance (Dec 28, 2026; Jesus: "a more condensed version of the subnet pages so ppl can quickly glance and
// go to the underlying resources for each subnet"): each one's links, and for members what stands out about it, from
// readings the site already has. Pure; the screen is subnets/_components/Glance.tsx.
import type { CodeSeen } from "./codeFeed.ts";
import type { ScoreCard, Verdict } from "./holdScore.ts";
import type { Move } from "./whales.ts";

export const LINK_KINDS = ["Website", "Code", "X", "Discord"] as const;
/** In the order of LINK_KINDS; an empty text: it has none. */
export type LinkRow = string[];
export const linkRow = (links: readonly { label: string; href: string }[]): LinkRow => LINK_KINDS.map((k) => links.find((l) => l.label === k)?.href ?? "");

/** What can go wrong, the worst first: the readings its score calls a risk, and a market too small to sell in (`thin`). The
 * first two make its score red whatever its points are. */
export const FLAGS = [
  { key: "removal", label: "Removal risk" },
  { key: "thin", label: "Thin market" },
  { key: "posts", label: "Quiet on X" },
  { key: "holders", label: "One big holder" },
  { key: "team", label: "Team can sell" },
  { key: "pool", label: "Pool shrinking" },
  { key: "inflation", label: "High inflation" },
] as const satisfies readonly { key: ScoreCard["parts"][number]["key"] | "thin"; label: string }[];
/** This many at once and it is one to be careful with; a red score is enough by itself. */
export const MANY_FLAGS = 3;

/** For members: what stands out about a subnet. Amounts in TAO. */
export type Sig = {
  /** Traded in a day, and what went in minus out over a day and a week. */
  vol: number | null;
  in1: number | null;
  in7: number | null;
  /** The day's volume as so many normal days, and what people bought and sold in it (marketDay.ts). */
  busy: number | null;
  side: [bought: number, sold: number] | null;
  /** A week of moves over $100,000: bought minus sold, the wallets that bought and the ones that sold. */
  wh: [tao: number, buyers: number, sellers: number] | null;
  /** Its part of the emissions next to its part of all subnets' market cap: 2 is twice its size. */
  em: number | null;
  /** Days since its team posted on X (xPosts.ts). */
  post: number | null;
  /** Places in FLAGS. */
  fl: number[];
};

/** A week's big moves by subnet; null: they were not read. */
export function whaleSums(moves: readonly Move[] | null, price: (n: number) => number): Map<number, [number, number, number]> | null {
  if (!moves) return null;
  const by = new Map<number, [number, number, number]>();
  for (const [, n, d] of moves) {
    const s = by.get(n) ?? [0, 0, 0];
    s[0] += d * price(n);
    s[d > 0 ? 1 : 2]++;
    by.set(n, s);
  }
  for (const s of by.values()) s[0] = Math.round(s[0]);
  return by;
}

export const flagsOf = (parts: readonly { key: string; tone?: string }[], thin: boolean): number[] =>
  FLAGS.flatMap((f, i) => ((f.key === "thin" ? thin : parts.some((p) => p.key === f.key && p.tone === "risk")) ? [i] : []));

/** What a filter reads of a subnet. `d7`: its price over seven days, in TAO. */
export type Glance = { n: number; cap: number | null; d7: number | null; score?: [number, Verdict]; code?: CodeSeen; sig?: Sig };

export type FilterKey = "all" | "star" | "whales" | "flow" | "quiet" | "emit" | "code" | "watch";
/** `say`: what puts a subnet in the list, under its button. */
export const FILTERS: readonly { key: FilterKey; label: string; say: string }[] = [
  { key: "all", label: "All", say: "" },
  { key: "star", label: "Starred", say: "The ones you starred, your watchlist on the Terminal too." },
  { key: "whales", label: "Whales buying", say: "Wallets that moved $100,000 or more bought more than they sold in 7 days." },
  { key: "flow", label: "TAO flowing in", say: "More TAO went in than came out in 7 days. The most for its size first." },
  { key: "quiet", label: "Quiet buying", say: "TAO is flowing in and the price has moved less than 5% in 7 days." },
  { key: "emit", label: "Emissions ahead", say: "Emissions are the new TAO Bittensor pays out. These get more than their size." },
  { key: "code", label: "Shipping code", say: "The team changed its public code in the past 7 days." },
  { key: "watch", label: "Watch out", say: "Close to removal, hard to sell, or three warnings at once." },
];

const FLAT = 0.05;
const IN_MIN = 0.0025;
/** From here on its emissions are ahead of its size. */
const AHEAD = 1.5;

/** A week's inflow next to its size; null: not known. */
export const inPart = (x: Glance): number | null => (x.sig?.in7 != null && x.cap ? x.sig.in7 / x.cap : null);

/** How strongly a subnet belongs in a list, the biggest number first; null: it does not. */
export function rankIn(x: Glance, key: FilterKey, starred: readonly number[], now: number): number | null {
  const s = x.sig;
  if (key === "all") return 0;
  if (key === "star") return starred.includes(x.n) ? 0 : null;
  if (key === "code") return x.code && x.code[1] > 0 && now - x.code[0] * 1000 < 8 * 86_400_000 ? x.code[1] + x.code[0] / 1e11 : null;
  if (!s) return null;
  const part = inPart(x);
  if (key === "whales") return s.wh && s.wh[0] > 0 ? s.wh[0] : null;
  if (key === "flow") return part !== null && part >= IN_MIN ? part : null;
  if (key === "quiet") return part !== null && part >= IN_MIN && x.d7 !== null && Math.abs(x.d7) < FLAT ? part : null;
  if (key === "emit") return s.em !== null && s.em >= AHEAD ? s.em : null;
  const red = s.fl.some((i) => i < 2);
  return red || s.fl.length >= MANY_FLAGS ? (red ? 10 : 0) + s.fl.length : null;
}

// A wallet pasted into the search (Jesus, Dec 28, 2026: "on that search bar I should be able to just paste a wallet and
// get its holding info as well not just subnets"): told from a subnet's name, and its readings put as whale watch shows a
// wallet. The readings are the visitor's own browser's (portfolio/_components/past.ts). Pure.
import type { Reading } from "./bags.ts";
import type { Hold, Whale } from "./whales.ts";

/** Written like a Bittensor address. Whether it is one, its checksum says (myWallet.ts bytesOf). */
export const isWallet = (text: string): boolean => /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(text.trim());
/** A piece of one, or one with a letter too many: no subnet has such a name. */
export const cutWallet = (text: string): boolean => /^5[1-9A-HJ-NP-Za-km-z]{17,}$/.test(text.trim()) && !isWallet(text);

/** Under this (TAO) a holding is what a sale left behind. */
const DUST = 0.01;
/** Its place when nobody counted: past every top ten. */
export const NO_PLACE = 0;

/**
 * What it holds now, what of it is new since a day, a week and 30 days ago (`was`; null: not read), and its TAO apart, the
 * most worth first. `listed`: the same wallet in whale watch's own list, which knows its place among the holders.
 */
export function lookOf(w: string, now: Reading, was: readonly (Reading | null)[] | null, price: (n: number) => number, listed?: Whale): Whale {
  const of = (r: Reading, n: number): number => r.h.find((x) => x[0] === n)?.[1] ?? 0;
  const all = new Set([now, ...(was ?? [])].flatMap((r) => (r ? r.h.map((x) => x[0]) : [])));
  const holds = [...all].flatMap((n): Hold[] => {
    if (n <= 0) return [];
    const x = of(now, n);
    const before = [0, 1, 2].map((i) => (was?.[i] ? of(was[i], n) : null));
    const px = price(n);
    if (px > 0 && Math.max(x, ...before.map((b) => b ?? 0)) * px < DUST) return [];
    const [d1, d7, d30] = before.map((b) => (b === null ? null : x - b));
    return [[n, x, d1, d7, d30, listed?.holds.find((h) => h[0] === n)?.[5] ?? NO_PLACE]];
  });
  return { w, holds: holds.sort((a, b) => b[1] * price(b[0]) - a[1] * price(a[0])), tao: of(now, 0) };
}

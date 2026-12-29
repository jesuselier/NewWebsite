"use client";

import { lookOf } from "@/lib/hub/walletLook";
import { pastKnown, totalOf, type Hold, type Whale, type WhaleView } from "@/lib/hub/whales";
import { usePrices } from "./bits";
import { useFollowed } from "./follow";
import { useWallets } from "./useLook";

/** A starred wallet. `x` null: nothing is known of it yet. `wait`: it, or what it held before, is still being read. */
export type Starred = { w: string; x: Whale | null; wait: boolean };

/**
 * Every wallet the member starred, the most worth first (Jesus, Dec 29, 2026: "for whale watch we should be able to star
 * wallets we want to track"). The page's list has what the biggest hold and held. Any other, and one it doesn't know the
 * whole past of, is read from the chain by the member's own browser: nobody else learns who is watched.
 */
export function useStarred(view: WhaleView): Starred[] {
  const { price } = usePrices(view);
  const ws = useFollowed();
  const listed = new Map([...view.movers, ...view.whales].map((x) => [x.w, x]));
  const known = new Set(ws.filter((w) => listed.has(w) && pastKnown(listed.get(w)!, (n) => view.price[n] ?? 0)));
  const read = useWallets(ws.filter((w) => !known.has(w)));
  const one = (w: string): Starred => {
    const here = listed.get(w);
    if (here && known.has(w)) return { w, x: here, wait: false };
    const got = read.get(w);
    if (got && got !== "failed") return { w, x: lookOf(w, got.now, got.was, price, here), wait: got.was === null };
    return { w, x: here ? { w, holds: here.holds.map((h): Hold => [h[0], h[1], null, null, null, h[5]]) } : null, wait: got !== "failed" };
  };
  const worth = (s: Starred) => (s.x ? totalOf(s.x, price) : -1);
  return ws.map(one).sort((a, b) => worth(b) - worth(a));
}

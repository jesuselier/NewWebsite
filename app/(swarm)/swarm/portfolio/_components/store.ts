"use client";

import { BAG_RANGES, MOST_OWN, MOST_WALLETS, type BagRange, type Holding } from "@/lib/hub/bags";
import { bytesOf } from "@/lib/hub/myWallet";
import { LOOKS, type Look } from "@/lib/hub/pnl";
import { keptList } from "../../_member/kept";

// What a member's Portfolio is made of, in their own browser only (Dec 28, 2026): the public addresses, what they typed
// in by hand, the news they have seen, and whether the amounts are hidden. None of it is ever sent to the site.
const isWallet = (x: unknown): x is string => typeof x === "string" && bytesOf(x) !== null;
const isHolding = (x: unknown): x is Holding => Array.isArray(x) && x.length === 2 && Number.isInteger(x[0]) && x[0] >= 0 && x[0] < 10_000 && Number.isFinite(x[1]) && x[1] >= 0;
const isWord = (x: unknown): x is string => typeof x === "string" && x.length < 80;

const wallets = keptList<string>("swarm-bags", isWallet, MOST_WALLETS);
const own = keptList<Holding>("swarm-bags-own", isHolding, MOST_OWN);
const seen = keptList<string>("swarm-bags-seen", isWord, 300);
const hidden = keptList<string>("swarm-bags-hide", isWord, 1);
const range = keptList<BagRange>("swarm-bags-range", (x): x is BagRange => BAG_RANGES.some((r) => r.key === x), 1);

/** What the member's PnL cards look like, once they picked. */
const look = keptList<Look>("swarm-pnl-look", (x): x is Look => LOOKS.some((l) => l.key === x), 1);

const NO_WALLETS: readonly string[] = [];
const NOTHING: readonly Holding[] = [];
export const useWallets = (): readonly string[] => wallets.use() ?? NO_WALLETS;
export const useOwn = (): readonly Holding[] => own.use() ?? NOTHING;
/** The same, outside a component: what this browser may keep of a wallet's past is only that of these (past.ts). */
export const myWallets = wallets.get;
/** What this browser keeps of the member's wallets, each under its address: what they hold now, and all they did (past.ts). */
export const NOW_KEY = "swarm-bags-now";
export const BOOK_KEY = "swarm-bags-acts";
/** One taken out leaves nothing behind in the browser: neither its address nor its trades (Dec 31, 2026). */
export function toggleWallet(w: string): void {
  wallets.toggle(w);
  if (wallets.get().includes(w)) return;
  for (const key of [NOW_KEY, BOOK_KEY]) {
    try {
      const all: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (!all || typeof all !== "object" || !(w in all)) continue;
      const rest = Object.entries(all).filter(([x]) => x !== w);
      if (rest.length) localStorage.setItem(key, JSON.stringify(Object.fromEntries(rest)));
      else localStorage.removeItem(key);
    } catch {
      // nothing was kept
    }
  }
}
export const addWallets = wallets.add;
export const putOwn = own.put;
/** Null: this browser has never shown any news. */
export const useSeen = (): readonly string[] | null => seen.use();
export const putSeen = seen.put;
/** The range every page and tile shows the member's wallets over (Jesus, Dec 29, 2026: "it should just be the same"). */
export const useRange = (): BagRange => range.use()?.[0] ?? "7d";
export const putRange = (next: BagRange): void => range.put([next]);
export const useLook = (): Look | null => look.use()?.[0] ?? null;
export const putLook = (next: Look): void => look.put([next]);
export const useHidden = (): boolean => (hidden.use() ?? NO_WALLETS).length > 0;
export const toggleHidden = (): void => hidden.toggle("on");

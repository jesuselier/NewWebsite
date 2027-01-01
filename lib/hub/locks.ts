// Stake locks (Jesus, Jan 1, 2027: "can we have something that tracks major conviction locks for subnets as well, major
// ones"). Tokens a wallet locked can't be sold: they back the validator it chose ("conviction") until the wallet lets the
// lock run down, half of what is left every 90 days. One that was told not to has no unlock date. Pure; the readings are
// in sources-locks.ts.
//
// Only a lock somebody made counts (tape.ts locksIn): in some subnets the team's cut of every payout locks by itself, a
// few dollars at a time. What a new one is worth is its tokens at the price of the block it was made in.
import { compact } from "./format.ts";
import { money } from "./whales.ts";

/** A new lock: its block, when (s), the subnet, the wallet, how many tokens, and what those were worth, in TAO. */
export type NewLock = readonly [block: number, at: number, n: number, w: string, tokens: number, tao: number];
/** A lock that stands: the subnet, the wallet, how many tokens, and 1 when it is running down. */
export type Lock = readonly [n: number, w: string, tokens: number, ends: 0 | 1];
/** What the pages show; whose the wallets are is in whale watch's own list (WhaleView.who). */
export type LocksView = {
  /** The major ones made lately, the newest first. */
  fresh: NewLock[];
  /** The biggest that stand, by what they are worth now, and every one that `fresh` is about. */
  top: Lock[];
  /** How many tokens there are outside the pool, by subnet: what a wallet's share is of on the other pages too. */
  supply: Record<number, number>;
};

/** Written down from this many TAO. */
export const LOCK_TAO = 150;
/** A lock is major from this much, in dollars. */
export const MAJOR_USD = 50_000;
/** As far back as the list goes. */
export const LOCK_DAYS = 90;
const MOST = 400;
const FRESH = 40;
const TOP = 30;

const idOf = (x: NewLock): string => `${x[0]} ${x[2]} ${x[3]} ${Math.round(x[4])}`;
/** Both lists as one, the newest first. `now`: ms. */
export function mergeLocks(have: readonly NewLock[], more: readonly NewLock[], now: number): NewLock[] {
  const by = new Map([...have, ...more].filter((x) => now / 1_000 - x[1] < LOCK_DAYS * 86_400).map((x) => [idOf(x), x]));
  return [...by.values()].sort((a, b) => b[0] - a[0] || b[5] - a[5]).slice(0, MOST);
}

/** One wallet can lock in several goes, minutes apart: that is one lock, at the time of the last. */
const GO_S = 3_600;
/** The ones worth telling. `made`: the newest first. */
export function majorOf(made: readonly NewLock[], usd: number): NewLock[] {
  const out: { x: NewLock; first: number }[] = [];
  const open = new Map<string, { x: NewLock; first: number }>();
  for (const x of made) {
    const k = `${x[2]} ${x[3]}`;
    const was = open.get(k);
    if (was && was.first - x[1] <= GO_S) {
      was.x = [was.x[0], was.x[1], was.x[2], was.x[3], was.x[4] + x[4], was.x[5] + x[5]];
      was.first = x[1];
    } else {
      const next = { x, first: x[1] };
      open.set(k, next);
      out.push(next);
    }
  }
  return out.map((o) => o.x).filter((x) => x[5] * usd >= MAJOR_USD);
}

/** `price`: TAO a token. */
export function locksView(made: readonly NewLock[], stand: readonly Lock[], supply: ReadonlyMap<number, number>, price: (n: number) => number, usd: number): LocksView {
  const fresh = majorOf(made, usd).slice(0, FRESH);
  const told = new Set(fresh.map((x) => `${x[2]} ${x[3]}`));
  const all = [...stand].sort((a, b) => b[2] * price(b[0]) - a[2] * price(a[0]));
  const top = all.filter((x, i) => i < TOP || told.has(`${x[0]} ${x[1]}`));
  return { fresh, top, supply: Object.fromEntries([...new Set([...fresh.map((x) => x[2]), ...top.map((x) => x[0])])].flatMap((n) => (supply.has(n) ? [[n, Math.round(supply.get(n)!)]] : []))) };
}
/** The biggest that stand, without the smaller ones that are there for the new ones' sake. */
export const biggestOf = (view: LocksView): Lock[] => view.top.slice(0, TOP);

/** How much of all the subnet's tokens: "4.7% of all tokens". */
export function partWords(tokens: number, supply: number | undefined): string | null {
  if (!supply || tokens <= 0) return null;
  const part = (tokens / supply) * 100;
  return part < 0.1 ? "Under 0.1% of all tokens" : `${part >= 10 ? Math.round(part) : Number(part.toFixed(1))}% of all tokens`;
}
/** When it can be sold; null: not known. */
export const endWords = (x: Lock | undefined): string | null => (x ? (x[3] ? "Half unlocks in 90 days" : "No unlock date") : null);

const PAGE_S = 30 * 86_400;
const PAGE_MOST = 3;
/** A subnet's own major locks of the past month as lines for its page. `made`: as majorOf gives them; `who`: what to call a wallet. */
export function pageLocks(made: readonly NewLock[], n: number, who: (w: string) => string, supply: number | undefined, usd: number, now: number): LockLine[] {
  return made
    .filter((x) => x[2] === n && now / 1_000 - x[1] < PAGE_S)
    .slice(0, PAGE_MOST)
    .map(([block, at, , w, tokens, tao]) => {
      const part = partWords(tokens, supply);
      return { id: `l${block}${w}`, at: at * 1_000, text: `${who(w)} locked ${compact(tokens)} tokens worth ${money(tao * usd)}${part ? `, ${part.replace("Under", "under")}` : ""}.` };
    });
}
export type LockLine = { id: string; at: number; /** "Chutes team locked 300K tokens worth $43K, 4.7% of all tokens." */ text: string };

// Whose the biggest wallets are, and when a locked one can sell (Jesus, Dec 28, 2026: "Biggest wallet you should confirm
// if it's a whale or team wallet / Because if it's locked it's not a big risk / if it is a team wallet and it's locked it
// should have an unlock schedule"). Pure; the readings are in lib/hub/sources-subnet-facts.ts.
//
// A wallet is the team's only when the chain says so: it owns the subnet, owns the subnet's main key, may move the
// owner's money, lets the owner act for it (Dec 28, 2026: "do enough research to understand if it is"), or its public
// profile carries the subnet's own website or name; or when the owner itself has said so in public (whaleNames.ts). Any
// other is not called that.
import { fallTone, pct, sale, type Tone } from "./subnetFacts.ts";
import type { Pool } from "./tradeCost.ts";
import { KNOWN } from "./whaleNames.ts";

export type WalletKind = "team" | "likely" | "peer" | "exchange" | "foundation" | "validator" | "miner" | "chain" | "whale";
/** One of the biggest wallets (all of the team's count as one); amounts in tokens. `of`: the subnet another team runs.
 * `fades`: the locked part that is unlocking bit by bit. `place`: 1 is the biggest; null: smaller than the tenth.
 * `ws`: the addresses it is. */
export type BigWallet = { ws: string[]; kind: WalletKind; of: number | null; total: number; locked: number; fades: number; place: number | null };

const EXCHANGES: ReadonlySet<string> = new Set(["5FHxxe8ZKYaNmGcSLdG5ekxXeZDhQnk9cbpHdsJW8RunGpSs"]);
const FOUNDATION: ReadonlySet<string> = new Set(["5EBuUXD6eXSSWVaT1NqaUQoAACUkAmEogzAfPQvDXTEQZ8Ff"]);
/** Sites many people share: having one in common says nothing. */
const SHARED = new Set(["github.com", "github.io", "x.com", "twitter.com", "vercel.app", "notion.site", "discord.gg", "discord.com", "medium.com", "t.me", "linktr.ee", "google.com"]);

/** A link's own domain (without "www." or a path); null: none, or one many people share. */
export function domainOf(url: string | undefined | null): string | null {
  const host = /^(?:https?:\/\/)?(?:www\.)?([a-z0-9.-]+\.[a-z]{2,})(?:[:/?#]|$)/i.exec((url ?? "").trim())?.[1]?.toLowerCase();
  const own = host?.split(".").slice(-2).join(".") ?? null;
  return own && !SHARED.has(own) ? own : null;
}

const plain = (s: string) => s.toLowerCase().replaceAll("τ", "t").replaceAll("ø", "o").normalize("NFKD").replace(/[^a-z0-9]/g, "");

export type Profile = { name: string; url: string };
export type SubnetTeam = {
  owner: string;
  /** Who owns the subnet's main key. */
  key: string | null;
  /** Wallets the owner lets move its money. */
  funds: readonly string[];
  /** The subnet's name and website on the chain. */
  name: string;
  site: string | null;
};

/** Whose a wallet is, from the chain alone; the subnet number for another subnet's owner. `acts`: who may act for this wallet. */
export function kindOf(wallet: string, team: SubnetTeam, profile: Profile | undefined, owners: ReadonlyMap<string, number>, ownerProfile?: Profile, acts: readonly string[] = []): [kind: Exclude<WalletKind, "miner">, of: number | null] {
  if (wallet === team.owner || wallet === team.key || team.funds.includes(wallet)) return ["team", null];
  if (acts.some((x) => x === team.owner || x === team.key || team.funds.includes(x))) return ["team", null];
  if (EXCHANGES.has(wallet)) return ["exchange", null];
  if (FOUNDATION.has(wallet)) return ["foundation", null];
  const site = domainOf(profile?.url);
  if (site && (site === domainOf(team.site) || site === domainOf(ownerProfile?.url))) return ["team", null];
  const name = plain(team.name);
  if (profile && name.length >= 5 && plain(profile.name).startsWith(name)) return ["team", null];
  const other = owners.get(wallet);
  if (other !== undefined) return ["peer", other];
  // "Owner24" is what the chain itself called a wallet that had set no name
  return profile?.name && !/^owner\d*$/.test(plain(profile.name)) ? ["validator", null] : ["whale", null];
}

/** A whale that could sell all it holds today (Jesus, Dec 30, 2026: "it should be the biggest wallet that isn't identified as
 * team or algod for example if he has most of his alpha locked / just 0% locked wallets that are whales"). A likely team
 * counts: nobody has confirmed it, and our guess must not make a subnet look safer (Dec 31, 2026). */
export const couldSell = (wallet: string, kind: WalletKind, total: number, locked: number): boolean => (kind === "whale" || kind === "miner" || kind === "likely") && !KNOWN[wallet] && locked < total * 0.005;

type Held = { wallet: string; total: number; locked: number; endless: boolean };

/** The biggest wallets, the team's as one: the first three, the team's, and the biggest whale that could sell it all. */
export function bigWallets(held: readonly Held[], kinds: (wallet: string) => [WalletKind, number | null, ...unknown[]], known: number): { wallets: BigWallet[]; team: { total: number; locked: number; fades: number }; whale: number | null } {
  const team = { total: 0, locked: 0, fades: 0 };
  const mine: string[] = [];
  const rest: BigWallet[] = [];
  for (const h of held) {
    const [kind, of] = kinds(h.wallet);
    const fades = h.endless ? 0 : h.locked;
    if (kind === "team") {
      mine.push(h.wallet);
      team.total += h.total;
      team.locked += h.locked;
      team.fades += fades;
    } else rest.push({ ws: [h.wallet], kind, of, total: h.total, locked: h.locked, fades, place: null });
  }
  const ours: BigWallet | null = team.total >= 1 ? { ws: mine, kind: "team", of: null, ...team, place: null } : null;
  const all = [...rest, ...(ours ? [ours] : [])].sort((a, b) => b.total - a.total);
  // under the tenth wallet's size its place is not known: only the first ten are read
  all.forEach((w, i) => (w.place = w.total >= known ? i + 1 : null));
  const most = all.find((w) => couldSell(w.ws[0], w.kind, w.total, w.locked));
  // 0: none of the ten biggest is such a whale; null: nobody's wallets were read
  return { wallets: all.filter((w, i) => i < 3 || w === ours || w === most), team, whale: most?.total ?? (rest.length ? 0 : null) };
}

/** How much of today's locked tokens is still locked after `days`: a lock with no end stays, the rest halves every `half` days. */
export const stillLocked = (locked: number, fades: number, days: number, half: number): number => (locked <= 0 ? 0 : (locked - fades + fades * 2 ** (-days / half)) / locked);

const DAY = 86_400_000;
export type Unlock = { /** No date: none of it is unlocking. */ endless: boolean; half: number; /** What is locked, in TAO. */ worth: number; steps: { when: string; part: number }[] };
/** The team's unlock schedule, a year ahead; null: next to nothing is locked. */
export function unlockPlan(team: { total: number; locked: number; fades: number }, at: number, half: number, price: number): Unlock | null {
  if (team.total < 1 || team.locked / team.total < 0.05) return null;
  const day = (d: number) => new Date(at + d * DAY).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "America/New_York" });
  return { endless: team.fades / team.locked < 0.005, half: Math.round(half), worth: team.locked * price, steps: [0, 90, 180, 270, 360].map((d) => ({ when: d ? day(d) : "Today", part: stillLocked(team.locked, team.fades, d, half) })) };
}

// chain: the account the chain keeps root stakers' subnet tokens in until they claim them (its "beta" escrow; bittensor.com/docs/
// guides/root-reborn). The only one of the chain's own among any subnet's ten biggest (102 of 139 subnets, Dec 28, 2026).
export const KIND_WORDS: Record<Exclude<WalletKind, "peer">, string> = { chain: "Root stakers", team: "Team wallet", likely: "Likely team wallet", exchange: "Exchange", foundation: "Opentensor Foundation", validator: "Validator", miner: "Top miner", whale: "Whale" };

export type WalletRow = { ws: string[]; who: string; kind: WalletKind; place: number | null; words: string; locked: number; /** Its part of all tokens. */ share: number; fall: number; /** Null: nobody can sell it at once, so it is no risk (root stakers'). */ tone: Tone | null };

/** How much of all tokens a wallet has, and how much of that is locked. */
function holdWords(share: number, total: number, locked: number, fades: number): string {
  const part = total > 0 ? Math.min(1, locked / total) : 0;
  return `Owns ${pct(share)} of all tokens, ${part < 0.005 ? "nothing locked" : `${pct(part)} locked${fades / locked > 0.5 ? " but unlocking" : ""}`}`;
}

/** Who a whale is, once somebody has said so (whaleNames.ts), and the subnet they work with, in words. */
function saidOf(kind: WalletKind, w: string, nameOf: (netuid: number) => string | null): { name: string | null; note: string | null } {
  const k = kind === "whale" ? KNOWN[w] : undefined;
  const net = k?.works === undefined ? null : nameOf(k.works);
  return { name: k?.name ?? null, note: net ? `Works with ${net}` : null };
}

/** The rows of the page: whose it is, how much it has, how much of that is locked, and the price if it sold the rest. */
export function walletRows(wallets: readonly BigWallet[], held: number, pool: Pool, nameOf: (netuid: number) => string | null): WalletRow[] {
  return wallets.map((w) => {
    const { fall } = sale(pool, Math.max(0, w.total - w.locked));
    const other = w.kind === "peer" && w.of !== null ? nameOf(w.of) : null;
    const share = held > 0 ? w.total / held : 0;
    // Jesus, Dec 28, 2026: "If it's root stakers it shouldn't be labeled red"
    const paid = w.kind === "chain";
    const said = saidOf(w.kind, w.ws[0], nameOf);
    const owns = holdWords(share, w.total, w.locked, w.fades);
    return {
      ws: w.ws,
      who: w.kind === "peer" ? (other ? `${other} team` : "Another subnet team") : (said.name ?? KIND_WORDS[w.kind]),
      kind: w.kind,
      place: w.place,
      words: paid ? "Kept for people staking TAO, paid out as they claim" : said.note ? `${said.note}. ${owns}` : owns,
      locked: w.total > 0 ? Math.min(1, w.locked / w.total) : 0,
      share,
      fall,
      tone: paid ? null : fallTone(fall),
    };
  });
}

/** One of a subnet's ten biggest wallets, one by one; amounts in tokens. */
export type TopWallet = { w: string; kind: WalletKind; of: number | null; /** The name on its public profile. */ name: string | null; total: number; locked: number };
export type TopRow = { w: string; kind: WalletKind; who: string; /** The subnet they work with, or how many wallets trade as one with it, in words. */ note?: string; /** Tokens, their part of all, the locked part of its own. */ total: number; share: number; locked: number; /** The price if it sold what is not locked. */ fall: number; tone: Tone | null };

/** What the members' own route answers with: one subnet's ten, and its token's price in TAO. */
export type TopTen = { n: number; rows: TopRow[]; price: number };

/** The ten biggest as a page shows them (Jesus, Dec 28, 2026: "I should be able to see top 10 wallets by clicking on it"). */
export function topRows(top: readonly TopWallet[], held: number, pool: Pool, nameOf: (netuid: number) => string | null, own: string, /** Said of a whale nobody has named. */ noteOf?: (w: string) => string | undefined): TopRow[] {
  return top.map((t) => {
    const { fall } = sale(pool, Math.max(0, t.total - t.locked));
    const other = t.of === null ? null : nameOf(t.of);
    const said = saidOf(t.kind, t.w, nameOf);
    const who = t.kind === "team" ? `${own} team` : t.kind === "likely" ? `Likely ${own} team` : t.kind === "peer" ? (other ? `${other} team` : "Another subnet team") : (said.name ?? t.name ?? KIND_WORDS[t.kind]);
    const note = said.note ?? (t.kind === "whale" && !said.name ? noteOf?.(t.w) : undefined);
    return { w: t.w, kind: t.kind, who, ...(note ? { note } : {}), total: t.total, share: held > 0 ? t.total / held : 0, locked: t.total > 0 ? Math.min(1, t.locked / t.total) : 0, fall, tone: t.kind === "chain" ? null : fallTone(fall) };
  });
}

// Whale watch (Jesus, Dec 28, 2026: "a tab where I can do whale watch / Top whale wallets that are moving or I might want
// to track", "at least 100k", "see top 10 wallets by clicking on it with the whale in question being highlighted").
// Pure: the chain's answer folded wallet by wallet, what each big wallet added or sold, and the words for it. The
// readings are in lib/hub/sources-whales.ts.
//
// A move is a wallet's tokens of one subnet now against the same wallet's a day, a week or 30 days ago, at today's price,
// so an order split into fifty counts as the one move it is. Tokens that left one wallet and arrived in another as they
// were have changed hands and not been sold: those are "sent".
import type { WalletKind } from "./subnetWallets.ts";
import type { TapeCodes } from "./tape.ts";

/** A move counts from this much, in dollars. */
export const MOVE_USD = 100_000;
export const WHALES = 150;
export const SPANS = [
  { key: "1d", label: "24 hours", days: 1 },
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
] as const;
export type SpanKey = (typeof SPANS)[number]["key"];

/** Every wallet's staked TAO (subnet 0) and subnet tokens, by the wallet's 32 bytes (one character a byte). */
export type Stakes = Map<string, Map<number, number>>;

/**
 * DelegateInfoRuntimeApi.get_delegates (runtime 508), folded by wallet: a list of { validator 32 bytes, take, its stakers:
 * [wallet 32 bytes, [[subnet, amount]]], owner 32 bytes, registrations, permits, return, daily }, every number a SCALE
 * compact one. Read by hand it takes a tenth of a second, against 1.3 s through the metadata's codec
 * (the two agreed on every wallet, Dec 28, 2026). Throws unless it ends exactly at the last byte: then the layout is another.
 */
export function foldStakes(b: Uint8Array): Stakes {
  let p = 0;
  const compact = (): number => {
    const first = b[p];
    if (first === undefined) throw new Error("stakes: the answer ends early");
    const mode = first & 3;
    if (mode === 0) return b[p++] >> 2;
    if (mode === 1) {
      const v = (b[p] | (b[p + 1] << 8)) >> 2;
      p += 2;
      return v;
    }
    const n = mode === 2 ? 4 : (b[p++] >> 2) + 4;
    let v = 0;
    for (let i = n - 1; i >= 0; i--) v = v * 256 + b[p + i];
    p += n;
    return mode === 2 ? Math.floor(v / 4) : v;
  };
  const key = (at: number): string => String.fromCharCode(...b.subarray(at, at + 32));
  const by: Stakes = new Map();
  const validators = compact();
  for (let i = 0; i < validators; i++) {
    p += 32;
    compact();
    const stakers = compact();
    for (let j = 0; j < stakers; j++) {
      if (p + 32 > b.length) throw new Error("stakes: the answer ends early");
      const w = key(p);
      p += 32;
      let m = by.get(w);
      if (!m) by.set(w, (m = new Map()));
      const held = compact();
      for (let k = 0; k < held; k++) {
        const n = compact();
        m.set(n, (m.get(n) ?? 0) + compact() / 1e9);
      }
    }
    p += 32;
    for (let list = 0; list < 2; list++) for (let k = compact(); k > 0; k--) compact();
    compact();
    compact();
  }
  if (p !== b.length) throw new Error(`stakes: read ${p} of ${b.length} bytes`);
  return by;
}

/** The chain's own accounts ("modl..."): pools and baskets, nobody's wallet. */
export const ofChain = (raw: string): boolean => raw.startsWith("modl");

export type Prices = ReadonlyMap<number, number>;
/** TAO that is not staked, by raw wallet; only of the wallets that were asked. */
export type Free = ReadonlyMap<string, number>;
/** A move of TAO itself has no subnet: this in its place. Staked TAO is subnet 0. */
export const TAO = -1;
const px = (price: Prices, n: number): number => (n <= 0 ? 1 : (price.get(n) ?? 0));
/** What a wallet's stake is worth, in TAO. */
export function worth(held: ReadonlyMap<number, number>, price: Prices): number {
  let v = 0;
  for (const [n, x] of held) v += x * px(price, n);
  return v;
}

/** What is kept of a past day: a holding worth `row` TAO or more, and everything a wallet worth `all` TAO or more has. */
export function bigRows(by: Stakes, price: Prices, row: number, all: number): [raw: string, held: [n: number, tokens: number][]][] {
  const out: [string, [number, number][]][] = [];
  for (const [w, m] of by) {
    if (ofChain(w)) continue;
    const whole = worth(m, price) >= all;
    const held = [...m].filter(([n, x]) => (whole ? x >= 1 : x * px(price, n) >= row)).map(([n, x]): [number, number] => [n, Math.round(x)]);
    if (held.length) out.push([w, held]);
  }
  return out;
}

/** One subnet (0: TAO staked at the root) of a whale: tokens now, what changed over each span, its place among the holders. */
export type Hold = [n: number, now: number, d1: number | null, d7: number | null, d30: number | null, place: number];
export type Whale = { w: string; /** TAO that is not staked, and what it changed by over each span. */ free: number; was: (number | null)[]; holds: Hold[] };
/** One wallet's change in one subnet (or in TAO), in tokens; `other`: the wallet its tokens went to or came from. */
export type Move = [w: string, n: number, by: number, other: string | null];

/** The biggest wallets with everything they hold; `free`: TAO that is not staked, by raw wallet. */
export function topWhales(by: Stakes, price: Prices, free: Free, count: number): string[] {
  return [...by]
    .filter(([w]) => !ofChain(w))
    .map(([w, m]): [string, number] => [w, worth(m, price) + (free.get(w) ?? 0)])
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map((x) => x[0]);
}

/** Every change worth `min` TAO or more, the biggest first. A fall in one wallet matched by the same rise in another (to
 * 1.5%, rewards come on top) is tokens sent, once from each side. */
export function movesOf(now: Stakes, then: Stakes, price: Prices, min: number): Move[] {
  const by = new Map<number, [string, number][]>();
  for (const w of new Set([...now.keys(), ...then.keys()])) {
    if (ofChain(w)) continue;
    const a = now.get(w);
    const b = then.get(w);
    for (const n of new Set([...(a?.keys() ?? []), ...(b?.keys() ?? [])])) put(by, n, w, (a?.get(n) ?? 0) - (b?.get(n) ?? 0), price, min);
  }
  return paired(by, price);
}

/**
 * TAO that left a wallet or came into it. What a wallet is worth, staked or not, changes at one day's prices only by
 * rewards and by what goes in and out: buying, selling and staking swap one for the other. So a change of the whole is
 * TAO sent or received; one smaller than a third of what it traded may be the prices it traded at, and is left out.
 */
export function taoMoves(now: Stakes, then: Stakes, freeNow: Free, freeThen: Free, price: Prices, min: number): Move[] {
  const by = new Map<number, [string, number][]>();
  for (const [w, was] of freeThen) {
    const is = freeNow.get(w);
    if (is === undefined || ofChain(w)) continue;
    const a = now.get(w);
    const b = then.get(w);
    let whole = is - was;
    let traded = 0;
    for (const n of new Set([...(a?.keys() ?? []), ...(b?.keys() ?? [])])) {
      const d = ((a?.get(n) ?? 0) - (b?.get(n) ?? 0)) * px(price, n);
      whole += d;
      if (n > 0) traded += Math.abs(d);
    }
    if (Math.abs(whole) > traded / 3) put(by, TAO, w, whole, price, min);
  }
  return paired(by, price);
}

function put(by: Map<number, [string, number][]>, n: number, w: string, d: number, price: Prices, min: number): void {
  if (Math.abs(d) * px(price, n) < min) return;
  const list = by.get(n);
  if (list) list.push([w, d]);
  else by.set(n, [[w, d]]);
}

function paired(by: ReadonlyMap<number, [string, number][]>, price: Prices): Move[] {
  const out: Move[] = [];
  for (const [n, list] of by) {
    const met = new Map<string, string>();
    for (const [w, d] of list.filter((x) => x[1] < 0)) {
      const near = list.filter(([x, up]) => up > 0 && !met.has(x) && Math.abs(up + d) <= -d * 0.015).sort((x, y) => Math.abs(x[1] + d) - Math.abs(y[1] + d))[0];
      if (near) {
        met.set(near[0], w);
        met.set(w, near[0]);
      }
    }
    for (const [w, d] of list) out.push([w, n, Math.round(d), met.get(w) ?? null]);
  }
  return bySize(out, price);
}

/** Staking what just came in, or sending what was just unstaked, is one move, not two: the staking half of it goes. */
export function onceEach(moves: readonly Move[]): Move[] {
  const tao = new Map(moves.filter((m) => m[1] === TAO).map((m) => [m[0], m[2]]));
  return moves.filter((m) => m[1] !== 0 || !tao.has(m[0]) || Math.abs(tao.get(m[0])! - m[2]) > Math.abs(m[2]) * 0.05);
}

/** Moves in order, the biggest first. */
export const bySize = (moves: readonly Move[], price: Prices): Move[] => [...moves].sort((x, y) => Math.abs(y[2]) * px(price, y[1]) - Math.abs(x[2]) * px(price, x[1]));

/** What some wallets are worth together, and what that changed by, in TAO at one day's prices; null: that day is not known. */
export function groupOf(ws: readonly string[], now: Stakes, then: Stakes | null, freeNow: Free, freeThen: Free | null, price: Prices): [worth: number, change: number | null] {
  const none = new Map<number, number>();
  const total = (by: Stakes, free: Free) => ws.reduce((s, w) => s + worth(by.get(w) ?? none, price) + (free.get(w) ?? 0), 0);
  const is = total(now, freeNow);
  return [Math.round(is), then && freeThen ? Math.round(is - total(then, freeThen)) : null];
}

/** One team's own wallets together: its subnet, the tokens they hold now, and what that changed by over each span. */
export type TeamMove = [n: number, now: number, d1: number | null, d7: number | null, d30: number | null];
/**
 * What every subnet's team did with its own token. Tokens sent between a team's own wallets cancel out. A past day keeps
 * no holding under about 100 TAO (sources-whales.ts), so a team without one that day has no change to show.
 */
export function teamMoves(teams: ReadonlyMap<number, readonly string[]>, now: Stakes, then: readonly (Stakes | null)[]): TeamMove[] {
  return [...teams].flatMap(([n, ws]): TeamMove[] => {
    const held = (by: Stakes) => ws.reduce((s, w) => s + (by.get(w)?.get(n) ?? 0), 0);
    const is = held(now);
    const [d1, d7, d30] = then.map((t) => {
      const was = t ? held(t) : 0;
      return was > 0 ? Math.round(is - was) : null;
    });
    return is >= 1 || d1 !== null || d7 !== null || d30 !== null ? [[n, Math.round(is), d1, d7, d30]] : [];
  });
}

/** The whales' rows: `then` in the order of SPANS, null where that day could not be read. Holdings worth under `row` TAO are left out. */
export function whaleRows(top: readonly string[], now: Stakes, then: readonly (Stakes | null)[], price: Prices, free: Free, freeThen: readonly (Free | null)[], row: number): { raw: string; free: number; was: (number | null)[]; holds: Hold[] }[] {
  // every subnet's holders by size, for a whale's place among them
  const sizes = new Map<number, number[]>();
  for (const [w, m] of now) if (!ofChain(w)) for (const [n, x] of m) if (x >= 1) (sizes.get(n) ?? sizes.set(n, []).get(n)!).push(x);
  for (const list of sizes.values()) list.sort((a, b) => b - a);
  const place = (n: number, x: number): number => {
    const list = sizes.get(n) ?? [];
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid] > x) lo = mid + 1;
      else hi = mid;
    }
    return lo + 1;
  };
  return top.map((raw) => {
    const m = now.get(raw) ?? new Map<number, number>();
    const gone = then.flatMap((t) => [...(t?.get(raw) ?? [])]).filter(([n]) => !m.has(n));
    const all = new Set([...[...m].filter(([n, x]) => x * px(price, n) >= row).map((x) => x[0]), ...gone.filter(([n, x]) => x * px(price, n) >= row).map((x) => x[0])]);
    const holds = [...all].map((n): Hold => {
      const x = m.get(n) ?? 0;
      const [d1, d7, d30] = then.map((t) => (t ? Math.round(x - (t.get(raw)?.get(n) ?? 0)) : null));
      return [n, Math.round(x), d1, d7, d30, place(n, x)];
    });
    holds.sort((a, b) => b[1] * px(price, b[0]) - a[1] * px(price, a[0]));
    const is = free.get(raw);
    const was = freeThen.map((f) => (is === undefined || f?.get(raw) === undefined ? null : Math.round(is - f.get(raw)!)));
    return { raw, free: Math.round(is ?? 0), was, holds };
  });
}

// ---------- what the pages show

export type Who = { kind: WalletKind | "bridge" | "contract"; /** What to call it; null: nobody has put a name to it. */ name: string | null; /** Its team's subnet. */ of: number | null };
export type WhaleNet = { name: string; slug: string; logo: string | null };
export type Group = [worth: number, change: number | null];
export type WhaleView = {
  at: number;
  taoUsd: number | null;
  /** How the live tape's trades are told from the chain's other events (tape.ts). */
  codes: TapeCodes;
  /** TAO per token when the page was made; the browser's live prices take over. */
  price: Record<number, number>;
  whales: Whale[];
  moves: Record<SpanKey, Move[] | null>;
  /** TAO kept on exchanges, and by the subnets' teams (their tokens too), with what each changed by; in TAO. */
  groups: Record<SpanKey, { exchanges: Group; teams: Group }>;
  /** Each team's own token in its own wallets. */
  team: TeamMove[];
  who: Record<string, Who>;
  nets: Record<number, WhaleNet>;
};

export const KIND_TAG: Record<Who["kind"], string> = { team: "Team", likely: "Likely team", peer: "Team", exchange: "Exchange", foundation: "Foundation", validator: "Validator", miner: "Miner", chain: "Bittensor", whale: "Whale", bridge: "Bridge", contract: "Smart contract" };

/** "5Hd2z…6pg4N" */
export const shortWallet = (w: string): string => (w.length > 11 ? `${w.slice(0, 5)}…${w.slice(-5)}` : w);

export type Act = "added" | "sold" | "sent" | "received" | "staked" | "unstaked";
/** What a move was. Subnet 0 is TAO staked or taken back out, which is not a sale. */
export function actOf([, n, by, other]: Move): Act {
  if (other || n === TAO) return by < 0 ? "sent" : "received";
  if (n === 0) return by < 0 ? "unstaked" : "staked";
  return by < 0 ? "sold" : "added";
}
export const ACT_WORDS: Record<Act, string> = { added: "Added", sold: "Sold", sent: "Sent", received: "Received", staked: "Staked", unstaked: "Unstaked" };
/** Green adds, red sells, everything else neither. */
export const actTone = (a: Act): "up" | "dn" | null => (a === "added" ? "up" : a === "sold" ? "dn" : null);

/** The change of everything a whale holds over a span, in TAO at `price`; null when that day was not read. */
export function flowOf(w: Whale, span: SpanKey, price: (n: number) => number): number | null {
  const i = SPANS.findIndex((s) => s.key === span);
  if (w.was[i] === null || w.holds.some((h) => h[i + 2] === null)) return null;
  return w.holds.reduce((s, h) => s + (h[i + 2] as number) * price(h[0]), w.was[i]!);
}
export const totalOf = (w: Whale, price: (n: number) => number): number => w.free + w.holds.reduce((s, h) => s + h[1] * price(h[0]), 0);

/** "$1.23M", "$357K", "$940" */
export function money(usd: number): string {
  const x = Math.abs(usd);
  if (x >= 999.5e6) return `$${(x / 1e9).toFixed(2)}B`;
  if (x >= 999_500) return `$${(x / 1e6).toFixed(x >= 9.995e6 ? 1 : 2)}M`;
  if (x >= 999.5) return `$${Math.round(x / 1e3)}K`;
  return `$${Math.round(x)}`;
}

// ---------- the alerts for the members' Discord

export type Alert = { key: string; usd: number; move: Move };
/** What was told, by wallet, subnet and act: how big it was then, and when the day's moves last had it (ms). */
export type Told = Record<string, [usd: number, seen: number]>;
/** A move that has been out of the day's list this long is forgotten: the next one like it is a new one. */
const FORGET_MS = 6 * 3_600_000;

/** Which of the day's moves to tell Discord about: the biggest `most` of those not told yet or at least twice as big since. */
export function newAlerts(moves: readonly Move[], price: Prices, taoUsd: number, told: Told, now: number, most: number): { alerts: Alert[]; told: Told } {
  const next: Told = Object.fromEntries(Object.entries(told).filter(([, t]) => now - t[1] < FORGET_MS));
  const alerts: Alert[] = [];
  for (const move of moves) {
    const act = actOf(move);
    // a transfer is told once, by the wallet that sent it when that is known; staking is no news about a subnet
    if (act === "staked" || (act === "received" && move[3] !== null)) continue;
    const usd = Math.abs(move[2]) * px(price, move[1]) * taoUsd;
    const key = `${move[0]}:${move[1]}:${act}`;
    const last = next[key];
    if (last) next[key] = [last[0], now];
    if (usd < MOVE_USD || (last && usd < last[0] * 2) || alerts.length >= most) continue;
    alerts.push({ key, usd, move });
    next[key] = [Math.round(usd), now];
  }
  return { alerts, told: next };
}

/** One alert as Discord takes it. Nobody is pinged, whatever a name on the chain says. */
export function alertBody(a: Alert, who: Who | undefined, to: Who | undefined, net: string, url: string): Record<string, unknown> {
  const clean = (s: string) => s.replace(/[*_~`|<>@\\[\]()]/g, "").slice(0, 60);
  const act = actOf(a.move);
  const by = who?.name ? clean(who.name) : `${KIND_TAG[who?.kind ?? "whale"]} ${shortWallet(a.move[0])}`;
  const what = a.move[1] <= 0 ? "TAO" : clean(net);
  const end = act !== "sent" || !a.move[3] ? "" : ` to ${to?.name ? clean(to.name) : to?.kind === "exchange" ? "an exchange" : shortWallet(a.move[3])}`;
  return {
    allowed_mentions: { parse: [] },
    embeds: [{ title: `${by} ${ACT_WORDS[act].toLowerCase()} ${money(a.usd)} of ${what}${end}`, description: "Over the past 24 hours", url, color: act === "added" ? 0x30d158 : act === "sold" ? 0xff4245 : 0x8e8e93 }],
  };
}

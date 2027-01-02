// Whale watch (Jesus, Dec 28, 2026: "a tab where I can do whale watch / Top whale wallets that are moving or I might want
// to track", "at least 100k", "see top 10 wallets by clicking on it with the whale in question being highlighted").
// Pure: the chain's answer folded wallet by wallet, what each big wallet added or sold, and the words for it. The
// readings are in lib/hub/sources-whales.ts.
//
// Subnet tokens only (Jesus, the same day: "A whale sending Tao isn't useful for whale tracker" / "Only subnets"): TAO,
// staked or not, counts nowhere here, and neither does a token that only changed wallets.
//
// A move is a wallet's tokens of one subnet now against the same wallet's a day, a week or 30 days ago, at today's price,
// so an order split into fifty counts as the one move it is. Tokens that left one wallet and arrived in another as they
// were have changed hands and not been sold: they are left out.
import type { WalletKind } from "./subnetWallets.ts";
import type { TapeCodes } from "./tape.ts";
import type { LocksView } from "./locks.ts";

/** A move counts from this much, in dollars. */
export const MOVE_USD = 100_000;
/**
 * From how much TAO a whale is told of in a subnet with this much TAO in its pool (Jesus, Jan 2, 2027: "set the limit
 * higher for whale buys and sells on something like a lium, like 1000 TAO before giving noti's"): what moves its price by
 * about one percent, to one digit, and never more than 1,000. On top of the least a list or an alert asks for anyway.
 */
export const whaleBar = (pool: number | undefined): number => Math.min(1_000, Number(((pool ?? 0) / 180).toPrecision(1)));
export const WHALES = 150;
export const SPANS = [
  { key: "1d", label: "24 hours", short: "24H", days: 1 },
  { key: "7d", label: "7 days", short: "7D", days: 7 },
  { key: "30d", label: "30 days", short: "30D", days: 30 },
] as const;
export type SpanKey = (typeof SPANS)[number]["key"];

/** Every wallet's subnet tokens (and staked TAO, subnet 0, as the chain answers it), by the wallet's 32 bytes (one character a byte). */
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
/** Staked TAO (subnet 0) is no subnet: it counts for nothing here. */
const px = (price: Prices, n: number): number => (n > 0 ? (price.get(n) ?? 0) : 0);
/** What a wallet's subnet tokens are worth, in TAO. */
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
    const held = [...m].filter(([n, x]) => n > 0 && (whole ? x >= 1 : x * px(price, n) >= row)).map(([n, x]): [number, number] => [n, Math.round(x)]);
    if (held.length) out.push([w, held]);
  }
  return out;
}

/** One subnet of a whale: tokens now, what changed over each span, its place among the holders. */
export type Hold = [n: number, now: number, d1: number | null, d7: number | null, d30: number | null, place: number];
export type Whale = { w: string; holds: Hold[]; /** Its TAO, staked or not: only of a wallet somebody looked up (walletLook.ts). */ tao?: number };
/** One wallet's change in one subnet, in tokens. */
export type Move = [w: string, n: number, by: number];

/** The wallets with the most in subnet tokens; `not`: wallets that are nobody's own (an exchange's, a bridge's). */
export function topWhales(by: Stakes, price: Prices, count: number, not: (raw: string) => boolean = () => false): string[] {
  return [...by]
    .filter(([w]) => !ofChain(w) && !not(w))
    .map(([w, m]): [string, number] => [w, worth(m, price)])
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map((x) => x[0]);
}

/** Every change of a subnet's tokens worth `min` TAO or more, the biggest first. A fall in one wallet matched by the same
 * rise in another (to 1.5%, rewards come on top) is tokens moved from wallet to wallet: neither side counts. */
export function movesOf(now: Stakes, then: Stakes, price: Prices, min: number): Move[] {
  const by = new Map<number, [string, number][]>();
  for (const w of new Set([...now.keys(), ...then.keys()])) {
    if (ofChain(w)) continue;
    const a = now.get(w);
    const b = then.get(w);
    for (const n of new Set([...(a?.keys() ?? []), ...(b?.keys() ?? [])])) {
      const d = (a?.get(n) ?? 0) - (b?.get(n) ?? 0);
      if (n <= 0 || Math.abs(d) * px(price, n) < min) continue;
      const list = by.get(n);
      if (list) list.push([w, d]);
      else by.set(n, [[w, d]]);
    }
  }
  const out: Move[] = [];
  for (const [n, list] of by) {
    const met = new Set<string>();
    for (const [w, d] of list) {
      if (d >= 0) continue;
      const near = list.filter(([x, up]) => up > 0 && !met.has(x) && Math.abs(up + d) <= -d * 0.015).sort((x, y) => Math.abs(x[1] + d) - Math.abs(y[1] + d))[0];
      if (near) met.add(near[0]).add(w);
    }
    for (const [w, d] of list) if (!met.has(w)) out.push([w, n, Math.round(d)]);
  }
  return bySize(out, price);
}

/** From this part on it kept nothing worth the name: a sale leaves crumbs, and rewards come in after it. */
const EVERYTHING = 0.99;
/** One line of the moves: a wallet's sells of the span together, or one subnet it added. `part`: how much of what it had
 * of them it sold (0.72); null: what it had is not known.
 * `out`: it has no subnet token left at all. `fresh`: it had none of the token before. `tao`: all together. */
export type MoveRow = { w: string; up: boolean; nets: number[]; tao: number; part: number | null; out: boolean; fresh: boolean };
/** "Sold everything" (no subnet token left), "Sold all" (of this one), "Sold 72%"; "Sold" when the part is not known. */
export const soldWords = ({ part, out }: Pick<MoveRow, "part" | "out">): string =>
  out ? "Sold everything" : part === null ? "Sold" : part >= EVERYTHING ? "Sold all" : part < 0.01 ? "Sold under 1%" : `Sold ${Math.round(part * 100)}%`;
/** Moves as lines, the biggest first: what one wallet sold is one line, however many subnets it left. `of`: the wallet
 * itself; undefined: only its move is known. `price`: TAO a token. */
export function moveRows(moves: readonly Move[], of: (w: string) => Whale | undefined, price: (n: number) => number): MoveRow[] {
  const held = (w: string, n: number): number | null => {
    const x = of(w);
    return x ? (x.holds.find((h) => h[0] === n)?.[1] ?? 0) : null;
  };
  const sells = new Map<string, Move[]>();
  const rows: MoveRow[] = [];
  for (const m of moves) {
    const [w, n, by] = m;
    const now = held(w, n);
    if (by >= 0) rows.push({ w, up: true, nets: [n], tao: by * price(n), part: null, out: false, fresh: now !== null && now > 0 && by / now >= EVERYTHING });
    else if (sells.has(w)) sells.get(w)!.push(m);
    else sells.set(w, [m]);
  }
  for (const [w, list] of sells) {
    const by = [...list].sort((a, b) => a[2] * price(a[1]) - b[2] * price(b[1]));
    let out = 0;
    let had: number | null = 0;
    for (const [, n, d] of by) {
      const now = held(w, n);
      out -= d * price(n);
      had = had === null || now === null ? null : had + (Math.max(0, now) - d) * price(n);
    }
    const all = of(w);
    const left = all ? all.holds.reduce((s, h) => s + h[1] * price(h[0]), 0) : null;
    rows.push({ w, up: false, nets: by.map((m) => m[1]), tao: out, part: had ? out / had : null, out: left !== null && left < out * (1 - EVERYTHING), fresh: false });
  }
  return rows.sort((a, b) => b.tao - a.tao);
}

/** Moves in order, the biggest first. */
export const bySize = (moves: readonly Move[], price: Prices): Move[] => [...moves].sort((x, y) => Math.abs(y[2]) * px(price, y[1]) - Math.abs(x[2]) * px(price, x[1]));

/** What some wallets' subnet tokens are worth together, and what that changed by, in TAO at one day's prices; null: that day is not known. */
export function groupOf(ws: readonly string[], now: Stakes, then: Stakes | null, price: Prices): Group {
  const none = new Map<number, number>();
  const total = (by: Stakes) => ws.reduce((s, w) => s + worth(by.get(w) ?? none, price), 0);
  const is = total(now);
  return [Math.round(is), then ? Math.round(is - total(then)) : null];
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
export function whaleRows(top: readonly string[], now: Stakes, then: readonly (Stakes | null)[], price: Prices, row: number): { raw: string; holds: Hold[] }[] {
  // every subnet's holders by size, for a whale's place among them
  const sizes = new Map<number, number[]>();
  for (const [w, m] of now) if (!ofChain(w)) for (const [n, x] of m) if (n > 0 && x >= 1) (sizes.get(n) ?? sizes.set(n, []).get(n)!).push(x);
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
    return { raw, holds };
  });
}

// ---------- what the pages show

export type Who = { kind: WalletKind | "bridge" | "contract"; /** What to call it; null: nobody has put a name to it. */ name: string | null; /** Its team's subnet. */ of: number | null; /** The subnet its owner works with, without being its team. */ works?: number; /** That, in words, or what the chain says about a wallet nobody has named (sources-whales.ts). */ note?: string };
export type WhaleNet = { name: string; slug: string; logo: string | null; tag?: string };
export type Group = [worth: number, change: number | null];
export type WhaleView = {
  at: number;
  taoUsd: number | null;
  /** How the live tape's trades are told from the chain's other events (tape.ts). */
  codes: TapeCodes;
  /** TAO per token when the page was made; the browser's live prices take over. */
  price: Record<number, number>;
  whales: Whale[];
  /** The wallets of the moves that are not among the biggest, so any row opens its holdings at once. */
  movers: Whale[];
  moves: Record<SpanKey, Move[] | null>;
  /** What the subnets' teams hold in subnet tokens, and what that changed by; in TAO. */
  teams: Record<SpanKey, Group>;
  /** Each team's own token in its own wallets. */
  team: TeamMove[];
  who: Record<string, Who>;
  nets: Record<number, WhaleNet>;
  /** Who locked tokens; missing when the chain did not say (locks.ts). */
  locks?: LocksView;
};

export const KIND_TAG: Record<Who["kind"], string> = { team: "Team", likely: "Likely team", peer: "Team", exchange: "Exchange", foundation: "Foundation", validator: "Validator", miner: "Miner", chain: "Root stakers", whale: "Whale", bridge: "Bridge", contract: "Smart contract" };

/** "5Hd2z…6pg4N" */
export const shortWallet = (w: string): string => (w.length > 11 ? `${w.slice(0, 5)}…${w.slice(-5)}` : w);

export type Act = "added" | "sold";
export const actOf = (m: Move): Act => (m[2] < 0 ? "sold" : "added");
export const ACT_WORDS: Record<Act, string> = { added: "Added", sold: "Sold" };

/** The change of a whale's subnet tokens over a span, in TAO at `price`; null when that day was not read. */
export function flowOf(w: Whale, span: SpanKey, price: (n: number) => number): number | null {
  const i = SPANS.findIndex((s) => s.key === span);
  if (w.holds.some((h) => h[i + 2] === null)) return null;
  return w.holds.reduce((s, h) => s + (h[i + 2] as number) * price(h[0]), 0);
}
export const totalOf = (w: Whale, price: (n: number) => number): number => w.holds.reduce((s, h) => s + h[1] * price(h[0]), 0);

// ---------- the wallets a member starred

/** A past day keeps everything a wallet had that was worth this much (TAO) that day, and of a smaller one only its big
 * holdings (sources-whales.ts): what a smaller one changed by can't be told from the list. */
export const KEPT_WHOLE = 2_000;
/** Whether the list knows all a wallet had on each past day. Half as much again, as prices were others then. */
export const pastKnown = (x: Whale, price: (n: number) => number): boolean =>
  SPANS.every(({ key }) => {
    const by = flowOf(x, key, price);
    return by !== null && totalOf(x, price) - by >= KEPT_WHOLE * 1.5;
  });

/** A change shows from this much, in dollars. */
export const CHANGE_USD = 1_000;
/** One wallet's change in one subnet, in TAO at `price`. `part`: of what it had there; null: it had none. `out`: all of it is gone. */
export type Shift = { w: string; n: number; tao: number; part: number | null; out: boolean };
/** Everything some wallets have more or less of than before, worth `min` TAO or more, the biggest first. */
export function shiftsOf(list: readonly Whale[], span: SpanKey, price: (n: number) => number, min: number): Shift[] {
  const i = SPANS.findIndex((s) => s.key === span) + 2;
  return list
    .flatMap(({ w, holds }) =>
      holds.flatMap((h): Shift[] => {
        const by = h[i];
        const tao = (by ?? 0) * price(h[0]);
        if (by === null || Math.abs(tao) < min) return [];
        const was = h[1] - by;
        return [{ w, n: h[0], tao, part: by > 0 && by / h[1] >= EVERYTHING ? null : by / was, out: by < 0 && -by / was >= EVERYTHING }];
      }),
    )
    .sort((a, b) => Math.abs(b.tao) - Math.abs(a.tao));
}
/** "New in this wallet", "12% more", "3x as much", "30% less", "Nothing left": whether it was bought or came from another wallet, nobody said. */
export function shiftWords({ tao, part, out }: Pick<Shift, "tao" | "part" | "out">): string {
  if (part === null) return "New in this wallet";
  if (out) return "Nothing left";
  const x = Math.abs(part);
  if (part >= 1) return `${Number((part + 1).toFixed(part < 9 ? 1 : 0))}x as much`;
  return `${x < 0.01 ? "Under 1%" : `${Math.round(x * 100)}%`} ${tao > 0 ? "more" : "less"}`;
}

/** "$1.23M", "$357K", "$940" */
export function money(usd: number): string {
  const x = Math.abs(usd);
  if (x >= 999.5e6) return `$${(x / 1e9).toFixed(2)}B`;
  if (x >= 999_500) return `$${(x / 1e6).toFixed(x >= 99.95e6 ? 0 : x >= 9.995e6 ? 1 : 2)}M`;
  if (x >= 999.5) return `$${Math.round(x / 1e3)}K`;
  return `$${Math.round(x)}`;
}

// ---------- the alerts for the members' Discord

export type Alert = { key: string; usd: number; move: Move };
/** What was told, by wallet, subnet and act: how big it was then, and when the day's moves last had it (ms). Under LOOKED: when somebody last looked. */
export type Told = Record<string, [usd: number, seen: number]>;
/** A move that was out of the day's list this long when it was last looked at is forgotten: the next one like it is a new
 * one. Hours in which nobody could look do not count, up to a day: every move of the day was told again after them. */
const FORGET_MS = 6 * 3_600_000;
const LOOKED = "";

/** Which of the day's moves to tell Discord about: the biggest `most` of those not told yet or at least twice as big since. */
export function newAlerts(moves: readonly Move[], price: Prices, taoUsd: number, told: Told, now: number, most: number, pools: ReadonlyMap<number, number> = new Map()): { alerts: Alert[]; told: Told } {
  const looked = told[LOOKED]?.[1] ?? now;
  const next: Told = Object.fromEntries(Object.entries(told).filter(([, t]) => looked - t[1] < FORGET_MS && now - t[1] < 86_400_000));
  next[LOOKED] = [0, now];
  const alerts: Alert[] = [];
  for (const move of moves) {
    const act = actOf(move);
    const usd = Math.abs(move[2]) * px(price, move[1]) * taoUsd;
    const key = `${move[0]}:${move[1]}:${act}`;
    const last = next[key];
    if (last) next[key] = [last[0], now];
    if (usd < Math.max(MOVE_USD, whaleBar(pools.get(move[1])) * taoUsd) || (last && usd < last[0] * 2) || alerts.length >= most) continue;
    alerts.push({ key, usd, move });
    next[key] = [Math.round(usd), now];
  }
  return { alerts, told: next };
}

/** One alert as Discord takes it. Nobody is pinged, whatever a name on the chain says. */
export function alertBody(a: Alert, who: Who | undefined, net: string, url: string): Record<string, unknown> {
  const clean = (s: string) => s.replace(/[*_~`|<>@\\[\]()]/g, "").slice(0, 60);
  const act = actOf(a.move);
  const by = who?.name ? clean(who.name) : `${KIND_TAG[who?.kind ?? "whale"]} ${shortWallet(a.move[0])}`;
  return {
    allowed_mentions: { parse: [] },
    embeds: [{ title: `${by} ${ACT_WORDS[act].toLowerCase()} ${money(a.usd)} of ${clean(net)}`, description: "Over the past 24 hours", url, color: act === "added" ? 0x30d158 : 0xff4245 }],
  };
}

// ---------- a member's own names for wallets (app/(swarm)/swarm/_member/labels.ts keeps them)

/** The names a member gave, by wallet address. */
export type Labels = Readonly<Record<string, string>>;
export const LABEL_MAX = 24;
const LABELS_MAX = 500;
const isWallet = (w: string): boolean => /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(w);
const tidy = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, LABEL_MAX).trim();

/** The kept names, whatever else is in there left out. */
export function labelsIn(kept: string | null): Labels {
  try {
    const got: unknown = JSON.parse(kept ?? "{}");
    if (typeof got !== "object" || got === null || Array.isArray(got)) return {};
    return Object.fromEntries(Object.entries(got).flatMap(([w, x]) => (isWallet(w) && typeof x === "string" && tidy(x) ? [[w, tidy(x)]] : [])).slice(0, LABELS_MAX));
  } catch {
    return {};
  }
}

/** With one wallet named; an empty name takes it off. */
export function withLabel(all: Labels, w: string, name: string): Labels {
  const rest = Object.entries(all).filter(([x]) => x !== w);
  const to = tidy(name);
  return Object.fromEntries(to && isWallet(w) ? [...rest.slice(-(LABELS_MAX - 1)), [w, to]] : rest);
}

/** What a wallet is called and the line under it: the member's own name first, then the public one, then what it is. */
export function calledAs(w: string, who: Who | undefined, label: string | undefined): { name: string; sub: string | null } {
  const kind = who?.kind ?? "whale";
  const known = who?.name ?? (kind === "whale" ? null : KIND_TAG[kind]);
  if (label) return { name: label, sub: known ? `${known} · ${shortWallet(w)}` : shortWallet(w) };
  if (who?.name) return { name: who.name, sub: who.of === null && kind !== "team" ? `${who.note ?? KIND_TAG[kind]} · ${shortWallet(w)}` : shortWallet(w) };
  return known ? { name: known, sub: shortWallet(w) } : { name: shortWallet(w), sub: who?.note ?? null };
}

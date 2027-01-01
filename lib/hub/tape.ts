// The live tape (Jesus, Dec 28, 2026: "often enough people can use the info like a trading terminal"): every purchase and
// sale of a subnet's token as its block arrives, read by the member's own browser from the public node, at no server
// cost, as the burns page follows the burns (burnsLive.ts).
//
// A block's events are one long SCALE list whose records can only be stepped over with the chain's metadata (450 KB), so
// the two kinds this needs are found by their own bytes instead: the numbers of the pallet and of the event come from
// the metadata on the server (sources-whales.ts), and a hit counts only when its whole record reads as one: a phase in
// front, fixed fields with values that can be, no topics, and another record or the end right after it.
// Pure, for the browser and Node alike.

/** System.Events' storage key. */
export const EVENTS_KEY = "0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7";
/** The numbers of SubtensorModule and of its events in the runtime's metadata. `paid`, `sent`: a pallet and an event each, of who paid for a transaction and of TAO that was sent (deeds.ts); `locked`: of stake that was locked (locks.ts). */
export type TapeCodes = { pallet: number; added: number; removed: number; locked?: number; paid?: readonly [number, number]; sent?: readonly [number, number] };
export type Trade = { /** The same trade, whoever reports it. */ id: string; block: number; ts: number; /** The wallet's 32 bytes, hex. */ w: string; n: number; buy: boolean; tao: number };

/** The smallest trade a list shows, in dollars. */
export const SIZES = [
  { key: "100", label: "$100+" },
  { key: "1000", label: "$1K+" },
  { key: "10000", label: "$10K+" },
] as const;
export type SizeKey = (typeof SIZES)[number]["key"];

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
export const hexOf = (b: Uint8Array, at: number, n: number): string => {
  let s = "";
  for (let i = at; i < at + n; i++) s += HEX[b[i]];
  return s;
};
const uint = (b: Uint8Array, at: number, n: number): number => {
  let v = 0;
  for (let i = n - 1; i >= 0; i--) v = v * 256 + b[at + i];
  return v;
};
export function bytesOfHex(hex: string): Uint8Array {
  const out = new Uint8Array((hex.length - 2) >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16);
  return out;
}

/** More than every TAO there can be: not an amount. */
const MAX_TAO = 21e6;
const MAX_SUBNET = 4_096;

/** Where the record's phase starts when one ends right before `at`; -1: none does. */
function phaseBefore(b: Uint8Array, at: number): number {
  // ApplyExtrinsic(u32) first: its index's high bytes are zero
  if (at >= 5 && b[at - 5] === 0 && b[at - 1] === 0 && b[at - 2] === 0) return at - 5;
  return at >= 1 && (b[at - 1] === 1 || b[at - 1] === 2) ? at - 1 : -1;
}

/** What a block's events say about one stake: `n` 0: staked TAO. `fee`: null in the blocks of before Apr 2025, whose records had none. */
export type StakeLine = { at: number; w: string; n: number; buy: boolean; tokens: number; tao: number; fee: number | null };

/** Another record starts at `at`, or the list ends there; the one before had no topics. */
const endsAt = (b: Uint8Array, at: number): boolean => b[at] === 0 && (at + 1 === b.length || b[at + 1] <= 2);

/** Tokens a wallet locked in one block: `w` its 32 bytes, hex. */
export type Locked = { at: number; w: string; n: number; tokens: number };
/** Every lock somebody made in one block's events. A team's cut that locks itself is written at the block's start, in nobody's transaction, and is left out. */
export function locksIn(b: Uint8Array, codes: TapeCodes): Locked[] {
  const out: Locked[] = [];
  if (codes.locked === undefined) return out;
  for (let at = b.indexOf(codes.pallet); at !== -1 && at + 2 < b.length; at = b.indexOf(codes.pallet, at + 1)) {
    if (b[at + 1] !== codes.locked || phaseBefore(b, at) !== at - 5) continue;
    // wallet, validator, subnet, tokens
    const p = at + 2;
    if (!endsAt(b, p + 74)) continue;
    const [n, tokens] = [uint(b, p + 64, 2), uint(b, p + 66, 8) / 1e9];
    if (!n || n >= MAX_SUBNET || !tokens || tokens >= MAX_TAO) continue;
    out.push({ at, w: hexOf(b, p, 32), n, tokens });
    at = p + 73;
  }
  return out;
}

/** Every stake that was added or removed in one block's events, in their order. `only`: the 32 bytes of one wallet, hex. */
export function linesOf(b: Uint8Array, codes: TapeCodes, only?: string): StakeLine[] {
  const out: StakeLine[] = [];
  const ends = (at: number) => endsAt(b, at);
  for (let at = b.indexOf(codes.pallet); at !== -1 && at + 2 < b.length; at = b.indexOf(codes.pallet, at + 1)) {
    const kind = b[at + 1];
    if (kind !== codes.added && kind !== codes.removed) continue;
    if (phaseBefore(b, at) === -1) continue;
    const p = at + 2;
    // wallet, validator, TAO, tokens, subnet, fee
    const now = ends(p + 90);
    if (!now && !ends(p + 82)) continue;
    const [rao, n] = [uint(b, p + 64, 8), uint(b, p + 80, 2)];
    if (n >= MAX_SUBNET || rao / 1e9 >= MAX_TAO) continue;
    const w = hexOf(b, p, 32);
    const buy = kind === codes.added;
    const fee = now ? uint(b, p + 82, 8) / 1e9 : null;
    // a sale's fee is taken in tokens, on top of those that were sold
    if (!only || only === w) out.push({ at, w, n, buy, tokens: uint(b, p + 72, 8) / 1e9 + (buy ? 0 : (fee ?? 0)), tao: rao / 1e9, fee });
    at = p + (now ? 89 : 81);
  }
  return out;
}

/**
 * Whether tokens were really bought or sold. Tokens that only move (to another validator, or into another wallet) are
 * written as a sale and a purchase as well, but nobody pays a fee for them: one in six of the records was that, and they
 * stood among the trades until Dec 29, 2026. In a swap only the sale pays; the purchase is told by that sale. `mine`: the
 * same wallet's lines in the block.
 */
export const isTrade = (x: StakeLine, mine: readonly StakeLine[]): boolean => (x.fee ?? 1) > 0 || mine.some((y) => y.buy !== x.buy && y.n !== x.n && (y.fee ?? 0) > 0 && Math.abs(y.tao - x.tao) <= 0.02 * x.tao);

/**
 * The trades in one block's events, in their order. A swap between two subnets is a sale and a purchase, and the chain
 * writes it as both: its StakeSwapped comes on top of the two and was counted as two more until Dec 29, 2026.
 */
export function tradesOf(b: Uint8Array, codes: TapeCodes, block: number, ts: number): Trade[] {
  const all = linesOf(b, codes);
  return all.filter((x) => x.n !== 0 && x.tao > 0 && isTrade(x, all.filter((y) => y.w === x.w))).map((x) => ({ id: `${block}-${x.at}-0`, block, ts, w: x.w, n: x.n, buy: x.buy, tao: x.tao }));
}

/** What a block did to one wallet: tokens that came (more than 0) or went, by subnet, and the TAO they were traded for; 0: they only moved. */
export type ActLine = readonly [n: number, tokens: number, tao: number];
/** `moved`: what its TAO did in that block, for the records that say no fee. */
export const actOf = (b: Uint8Array, codes: TapeCodes, w: string, moved: number): ActLine[] => actFrom(linesOf(b, codes, w), moved);
/** The same, of the wallet's own lines. */
export function actFrom(lines: readonly StakeLine[], moved: number): ActLine[] {
  const mine = lines.filter((x) => x.tokens > 0);
  const paid = mine.reduce((s, x) => s + (x.buy ? -x.tao : x.tao), 0);
  const known = mine.every((x) => x.fee !== null);
  // before there was a fee in them: what moved for nothing left the TAO as it was
  const still = !known && Math.abs(paid) > 0.001 && Math.abs(moved) < Math.abs(paid) * 0.3;
  const by = new Map<string, [number, number, number]>();
  for (const x of mine) {
    const trade = x.n !== 0 && (known ? isTrade(x, mine) : !still);
    const key = `${x.n} ${trade ? x.buy : ""}`;
    const l = by.get(key) ?? [x.n, 0, 0];
    by.set(key, [x.n, l[1] + (x.buy ? x.tokens : -x.tokens), l[2] + (trade ? x.tao : 0)]);
  }
  // from one validator to another in the same subnet: nothing came or went
  return [...by.values()].filter((l) => Math.abs(l[1]) > 1e-6).map(([n, tokens, tao]): ActLine => [n, Number(tokens.toPrecision(10)), Number(tao.toPrecision(10))]);
}

/** Trades kept, the newest first; the same block heard twice counts once, and a fork's copy replaces the first one's. */
export function mergeTrades(have: readonly Trade[], next: readonly Trade[], block: number, keep: number): Trade[] {
  return [...next, ...have.filter((t) => t.block !== block)].sort((a, b) => b.block - a.block || (a.id < b.id ? 1 : -1)).slice(0, keep);
}

/** The last blocks' trades as our server hands them out (api/hub/tape); `times`: when each block was, from `block` back, null where it was not read. */
export type TapeStart = { block: number; at: number; times: (number | null)[]; trades: Omit<Trade, "ts">[] };
/** When a block of that answer was, ms: its own time, or 12 s a block back from the next one that has its own. */
export function timeIn(got: Pick<TapeStart, "block" | "at" | "times">, block: number): number {
  const back = got.block - block;
  for (let i = back; i >= 0; i--) {
    const t = got.times[i];
    if (t) return t - (back - i) * 12_000;
  }
  return got.at - back * 12_000;
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
/** An address's 32 bytes, hex (its last two are a checksum, not looked at here). */
export function rawOfAddress(address: string): string {
  let x = BigInt(0);
  for (const c of address) x = x * BigInt(58) + BigInt(Math.max(0, B58.indexOf(c)));
  return x.toString(16).padStart(70, "0").slice(2, 66);
}
/** The first characters of the address of 32 bytes: all but the last few are the same whatever the checksum is. */
export function addressStart(raw: string, n = 6): string {
  let x = BigInt(`0x2a${raw}8000`);
  let s = "";
  while (x > BigInt(0)) {
    s = B58[Number(x % BigInt(58))] + s;
    x /= BigInt(58);
  }
  return s.slice(0, n);
}

/** TAO bought and sold on the tape since `from` (ms), by subnet. */
export function tapeFlow(trades: readonly Trade[], from: number): { bought: number; sold: number; by: Map<number, number> } {
  let bought = 0;
  let sold = 0;
  const by = new Map<number, number>();
  for (const t of trades) {
    if (t.ts < from) continue;
    if (t.buy) bought += t.tao;
    else sold += t.tao;
    by.set(t.n, (by.get(t.n) ?? 0) + (t.buy ? t.tao : -t.tao));
  }
  return { bought, sold, by };
}

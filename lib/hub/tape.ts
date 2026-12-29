// The live tape (Jesus, Dec 28, 2026: "often enough people can use the info like a trading terminal"): every purchase and
// sale of a subnet's token as its block arrives, read by the member's own browser from the public node, at no server
// cost, as the burns page follows the burns (burnsLive.ts).
//
// A block's events are one long SCALE list whose records can only be stepped over with the chain's metadata (450 KB), so
// the four kinds this needs are found by their own bytes instead: the numbers of the pallet and of the event come from
// the metadata on the server (sources-whales.ts), and a hit counts only when its whole record reads as one: a phase in
// front, fixed fields with values that can be, no topics, and another record or the end right after it.
// Pure, for the browser and Node alike.

/** System.Events' storage key. */
export const EVENTS_KEY = "0x26aa394eea5630e07c48ae0c9558cef780d41e5e16056765bc8461851072c9d7";
/** The numbers of SubtensorModule and of its events in the runtime's metadata. */
export type TapeCodes = { pallet: number; added: number; removed: number; swapped: number };
export type Trade = { /** The same trade, whoever reports it. */ id: string; block: number; ts: number; /** The wallet's 32 bytes, hex. */ w: string; n: number; buy: boolean; tao: number };

/** The smallest trade a list shows, in dollars. */
export const SIZES = [
  { key: "100", label: "$100+" },
  { key: "1000", label: "$1K+" },
  { key: "10000", label: "$10K+" },
] as const;
export type SizeKey = (typeof SIZES)[number]["key"];

const HEX = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
const hexOf = (b: Uint8Array, at: number, n: number): string => {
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

/** The trades in one block's events, in their order. A swap between two subnets is a sale and a purchase. */
export function tradesOf(b: Uint8Array, codes: TapeCodes, block: number, ts: number): Trade[] {
  const out: Trade[] = [];
  const good = (n: number, rao: number) => n > 0 && n < MAX_SUBNET && rao > 0 && rao / 1e9 < MAX_TAO;
  const ends = (at: number) => b[at] === 0 && (at + 1 === b.length || b[at + 1] <= 2);
  for (let at = b.indexOf(codes.pallet); at !== -1 && at + 2 < b.length; at = b.indexOf(codes.pallet, at + 1)) {
    const kind = b[at + 1];
    if (kind !== codes.added && kind !== codes.removed && kind !== codes.swapped) continue;
    const from = phaseBefore(b, at);
    if (from === -1) continue;
    const p = at + 2;
    const push = (n: number, buy: boolean, tao: number, k: number) => out.push({ id: `${block}-${at}-${k}`, block, ts, w: hexOf(b, p, 32), n, buy, tao: tao / 1e9 });
    if (kind === codes.swapped) {
      // wallet, validator, from, to, TAO
      if (!ends(p + 76)) continue;
      const [a, z, rao] = [uint(b, p + 64, 2), uint(b, p + 66, 2), uint(b, p + 68, 8)];
      if (rao <= 0 || rao / 1e9 >= MAX_TAO || a >= MAX_SUBNET || z >= MAX_SUBNET || a === z) continue;
      if (a > 0) push(a, false, rao, 0);
      if (z > 0) push(z, true, rao, 1);
      at = p + 75;
    } else {
      // wallet, validator, TAO, tokens, subnet, fee
      if (!ends(p + 90)) continue;
      const [rao, n] = [uint(b, p + 64, 8), uint(b, p + 80, 2)];
      if (!good(n, rao)) continue;
      push(n, kind === codes.added, rao, 0);
      at = p + 89;
    }
  }
  return out;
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

// Where to look for what a wallet did (Dec 31, 2026; Jesus: "I wonder if for the portfolio tab we can have it find your
// trades faster and for whale wallets / It's kinda slow in putting that information up").
//
// The chain keeps no list of a wallet's trades, so the member's browser closes in on each by asking what the wallet had at
// this block and at that one (walletBook.ts): some 130 questions for a month of a busy one. Our server reads every block
// anyway, for the subnets' trades (sources-trades.ts). So it also notes which wallets did something in which block, for
// everybody on the chain alike, and hands that out by the day. The browser takes the days its wallet changed in, finds
// the wallet in them by itself, and asks the chain about those very blocks. No address ever goes to our server; what a
// block says of the wallet still comes from the chain, and a deed the notes don't have is looked for as before.
//
// A day is some 70 KB: four bytes of the wallet, how many, and two bytes for each block. Pure, for the browser and Node alike.
import { linesOf, type ActLine, type TapeCodes } from "./tape.ts";

/** A day of blocks, by its number: block 7,200 begins day 1. And the parts the server keeps it in, four hours each. */
export const DEED_DAY = 7_200;
export const DEED_PART = 1_200;
/** So many days of notes are kept. */
export const DEED_DAYS = 30;
/** One that does more than this in four hours is a machine: its blocks would be most of the notes. */
const MOST = 60;
/** Less TAO than this coming in is dust (walletBook.ts says the same). */
const DUST = 0.001;

/** What the wallets did in some blocks: by the first four bytes of each, the block's place in its day or part, and whether subnet tokens or staked TAO moved. */
export type Deeds = Map<number, Map<number, boolean>>;
const startOf = (raw: Uint8Array, at: number): number => ((raw[at] << 24) | (raw[at + 1] << 16) | (raw[at + 2] << 8) | raw[at + 3]) >>> 0;
/** The same of an address's 32 bytes in hex. */
export const deedKey = (hex: string): number => parseInt(hex.slice(0, 8), 16);

/**
 * Every wallet a block's events name as having done something: staked or unstaked, paid for a transaction, sent TAO or got
 * some. Of the last three only those that `holds` says hold something: the others are exchanges' customers, twice as many as all the rest.
 */
export function deedsIn(b: Uint8Array, codes: TapeCodes, holds: (key: number) => boolean): Map<number, boolean> {
  const out = new Map<number, boolean>();
  for (const x of linesOf(b, codes)) out.set(deedKey(x.w), true);
  const ends = (at: number) => b[at] === 0 && (at + 1 === b.length || b[at + 1] <= 2);
  const other = (at: number) => {
    const key = startOf(b, at);
    if (!out.has(key) && holds(key)) out.set(key, false);
  };
  const { paid, sent } = codes;
  if (!paid || !sent) return out;
  // a record of a signed transaction: a zero, its place in the block in four bytes, the pallet, the event
  for (let i = b.indexOf(0); i !== -1 && i + 40 < b.length; i = b.indexOf(0, i + 1)) {
    if (b[i + 2] || b[i + 3] || b[i + 4]) continue;
    const at = i + 7;
    // who paid, how much, the tip
    if (b[i + 5] === paid[0] && b[i + 6] === paid[1] && ends(at + 48)) other(at);
    // from whom, to whom, how much
    else if (b[i + 5] === sent[0] && b[i + 6] === sent[1] && ends(at + 72)) {
      let rao = 0;
      for (let j = 7; j >= 0; j--) rao = rao * 256 + b[at + 64 + j];
      if (rao / 1e9 <= DUST) continue;
      other(at);
      other(at + 32);
    }
  }
  return out;
}

/** With what another block, or part, says; `by`: where its places begin in this one. */
export function addDeeds(to: Deeds, key: number, place: number, traded: boolean): void {
  let m = to.get(key);
  if (!m) to.set(key, (m = new Map()));
  m.set(place, traded || (m.get(place) ?? false));
}

const TRADED = 0x8000;
/** Four bytes of the wallet, how many in two, and each block's place in two, its first bit for a trade; the wallets in order. */
export function packDeeds(d: Deeds, most = MOST): Uint8Array {
  const all = [...d].filter(([, m]) => m.size <= most).sort((a, b) => a[0] - b[0]);
  const out = new DataView(new ArrayBuffer(all.reduce((s, [, m]) => s + 6 + m.size * 2, 0)));
  let at = 0;
  for (const [key, m] of all) {
    out.setUint32(at, key);
    out.setUint16(at + 4, m.size);
    at += 6;
    for (const [place, traded] of [...m].sort((a, b) => a[0] - b[0])) {
      out.setUint16(at, place | (traded ? TRADED : 0));
      at += 2;
    }
  }
  return new Uint8Array(out.buffer);
}
/** Walks through what was packed; `only`: those wallets. `by`: where the places begin. Throws when it does not end with the last byte. */
export function unpackDeeds(b: Uint8Array, by = 0, only?: ReadonlySet<number>, into: Deeds = new Map()): Deeds {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at = 0;
  while (at < b.length) {
    const key = v.getUint32(at);
    const n = v.getUint16(at + 4);
    at += 6;
    if (at + n * 2 > b.length) throw new Error("deeds: ends early");
    if (!only || only.has(key))
      for (let i = 0; i < n; i++) {
        const x = v.getUint16(at + i * 2);
        addDeeds(into, key, by + (x & (TRADED - 1)), (x & TRADED) !== 0);
      }
    at += n * 2;
  }
  return into;
}

/**
 * A big wallet's own deeds, with what each block did to it (tape.ts actOf): our server notes those as it reads, for the
 * wallets on whale watch, and their blocks need not be read by every member who opens one. Newest first, no more than walletBook.ts looks for.
 */
export type WhaleActs = [b: number, m: ActLine[]][];
export const WHALE_ACTS = 400;
export function mergeActs(have: WhaleActs, more: WhaleActs, from: number): WhaleActs {
  return [...new Map([...have, ...more]).entries()].filter(([b]) => b >= from).sort((a, b) => b[0] - a[0]).slice(0, WHALE_ACTS);
}
/** The whales are handed out in sixteen lots, by the first letter of their 32 bytes in hex: which of a lot somebody looks at is not said. */
export const lotOf = (hex: string): string => hex[0];
export const LOTS = [..."0123456789abcdef"];

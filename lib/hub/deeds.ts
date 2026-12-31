// What every wallet did, from our server's notes (Dec 31, 2026; Jesus: "I wonder if for the portfolio tab we can have it
// find your trades faster and for whale wallets", "How do we get it to read wallets even faster? It's still quite slow").
//
// The chain keeps no list of a wallet's trades. The member's browser had to close in on each by asking what the wallet had
// at this block and at that one (walletBook.ts), and then to read each trade's own block: some hundreds of questions, at
// half a second to two each. Our server reads every block anyway, for the subnets' trades (sources-trades.ts). So it also
// notes which wallets did something in which block and what that was, for everybody on the chain alike: the tokens that
// came or went, the TAO they were traded for, how often the wallet paid for a transaction, and by how much its own TAO
// changed. A block's records of transfers and fees say the last to the sixth decimal (forty of them, Dec 31, 2026). With
// that the browser asks the chain what the wallet had at the start and at the end, sees that the notes lead from one to
// the other, and is done (walletBook.ts toldLooks); where they don't, it looks for itself as before.
//
// The notes are handed out by the day, the same file for everybody: whoever wants a wallet's own looks for it in there. No
// address ever goes to our server, nor a part of one, which is also why the next wallet somebody opens is there at once.
//
// Kept for ninety days, the longest range the pages show ("If we took up to the last 90 days ... would that be too much?
// Also what if trades ramp up"): four hours are never more than MOST_BYTES, whatever happens on the chain, so all of them
// stay under 110 MB in the store (some 25 MB as things are). Pure, for the browser and Node alike.
import { actFrom, hexOf, linesOf, type ActLine, type TapeCodes } from "./tape.ts";
import { cover, type Range } from "./tradeBook.ts";

/** The parts the notes are kept in, four hours each, and those they are handed out in. */
export const DEED_PART = 1_200;
export const DEED_DAY = 7_200;
export const DAY_PARTS = DEED_DAY / DEED_PART;
/** So many days of them are kept. */
export const DEED_DAYS = 90;
/** Every so many blocks the notes say when that was. */
export const TIME_EVERY = 100;
const TIMES = DEED_PART / TIME_EVERY;
/** One that does more than this in four hours is a machine: its deeds would be most of the notes. They say so, and it is read from the chain. */
const MOST = 60;
/** And when there is so much going on that a part would grow past this, the busiest go the same way until it doesn't (it was some 34 KB on Dec 31, 2026). */
const MOST_BYTES = 150_000;
/** Less TAO than this coming in is dust (walletBook.ts says the same). */
const DUST = 0.001;

/** What a block did to a wallet. `f`: its own TAO, more or less by so much; `x`: how often it paid for a transaction; `m`: the tokens that moved, if any (tape.ts). */
export type Deed = { f: number; x: number; m: readonly ActLine[] };
/** By the first four bytes of each wallet, and the block's place in its part. Null: a machine. */
export type Deeds = Map<number, Map<number, Deed> | null>;
/** Notes of one part: when some of its blocks were (seconds; 0: not known) and the deeds. */
export type Part = { times: number[]; deeds: Deeds };

/** The first four bytes of an address's 32, in hex. */
export const deedKey = (hex: string): number => parseInt(hex.slice(0, 8), 16);

const raoAt = (b: Uint8Array, at: number): number => {
  let x = 0;
  for (let j = 7; j >= 0; j--) x = x * 256 + b[at + j];
  return x / 1e9;
};

/**
 * What a block did to every wallet its events name: staked or unstaked, paid for a transaction, sent TAO or got some. Of
 * those that did no more than the last three only the ones that `holds` says hold something: the others are exchanges'
 * customers, twice as many as all the rest.
 */
export function deedsIn(b: Uint8Array, codes: TapeCodes, holds: (key: number) => boolean): Map<number, Deed> {
  const by = new Map<string, ReturnType<typeof linesOf>>();
  for (const x of linesOf(b, codes)) by.set(x.w, [...(by.get(x.w) ?? []), x]);
  const out = new Map<number, Deed>([...by].map(([w, lines]) => [deedKey(w), { f: 0, x: 0, m: actFrom(lines, 0) }]));
  const { paid, sent } = codes;
  if (!paid || !sent) return out;
  const ends = (at: number) => b[at] === 0 && (at + 1 === b.length || b[at + 1] <= 2);
  const moves: [key: number, by: number, signed: number][] = [];
  // a record of a signed transaction: a zero, its place in the block in four bytes, the pallet, the event
  for (let i = b.indexOf(0); i !== -1 && i + 40 < b.length; i = b.indexOf(0, i + 1)) {
    if (b[i + 2] || b[i + 3] || b[i + 4]) continue;
    const at = i + 7;
    // who paid, how much, the tip
    if (b[i + 5] === paid[0] && b[i + 6] === paid[1] && ends(at + 48)) moves.push([deedKey(hexOf(b, at, 4)), -raoAt(b, at + 32), 1]);
    // from whom, to whom, how much
    else if (b[i + 5] === sent[0] && b[i + 6] === sent[1] && ends(at + 72)) {
      const tao = raoAt(b, at + 64);
      moves.push([deedKey(hexOf(b, at, 4)), -tao, 0], [deedKey(hexOf(b, at + 32, 4)), tao, 0]);
    }
  }
  for (const [key, tao, signed] of moves) if (!out.has(key) && (signed || Math.abs(tao) > DUST) && holds(key)) out.set(key, { f: 0, x: 0, m: [] });
  for (const [key, tao, signed] of moves) {
    const d = out.get(key);
    if (d) out.set(key, { ...d, f: d.f + tao, x: d.x + signed });
  }
  return out;
}

export const newPart = (): Part => ({ times: Array(TIMES).fill(0) as number[], deeds: new Map() });
/** With what another reading of the part says; `place`: the block's in it. A machine stays one. */
export function addDeed(to: Part, key: number, place: number, d: Deed): void {
  const m = to.deeds.get(key);
  if (m === null) return;
  if (m) m.set(place, d);
  else to.deeds.set(key, new Map([[place, d]]));
}

/** What the trades of a deed alone do to a wallet's TAO: nearly always all that happened to it. */
const byTrades = (m: readonly ActLine[]): number => m.reduce((s, [n, tokens, tao]) => s + (n === 0 ? -tokens : tokens > 0 ? -tao : tao), 0);
/** The network's fee, some 0.0002 TAO, is not worth four bytes: toldLooks allows for it. */
export const FEES = 0.002;

// Four bytes of the wallet, how many deeds in one (none: a machine), and of each: two bytes for its place in the part, how
// many lines it has, how often the wallet paid, and whether its TAO did something else than its trades say, which then
// follows in four; and ten for each line: the subnet, the tokens, the TAO. In front: when every hundredth block was.
const PLACES = 0x7ff;
const LINES = 11;
const PAID = 13;
const APART = 0x8000;
const MANY = 3;
const FRONT = TIMES * 4;

const apart = (d: Deed): boolean => Math.abs(d.f - byTrades(d.m)) > FEES;
const sizeOf = (m: ReadonlyMap<number, Deed>): number => [...m.values()].reduce((x, d) => x + 2 + (apart(d) ? 4 : 0) + (d.m.length >= MANY ? 1 : 0) + Math.min(255, d.m.length) * 10, 0);
/** A part as it is kept. */
export function packPart(p: Part, bytes = MOST_BYTES): Uint8Array {
  let size = FRONT + p.deeds.size * 5;
  const kept = new Map<number, ReadonlyMap<number, Deed>>();
  for (const [key, m, n] of [...p.deeds].flatMap(([key, m]) => (m && m.size <= MOST ? [[key, m, sizeOf(m)] as const] : [])).sort((a, b) => a[2] - b[2])) {
    if (size + n > bytes) break;
    size += n;
    kept.set(key, m);
  }
  const all = [...p.deeds.keys()].sort((a, b) => a - b).map((key) => [key, [...(kept.get(key) ?? [])].sort((a, b) => a[0] - b[0])] as const);
  const v = new DataView(new ArrayBuffer(size));
  p.times.forEach((t, i) => v.setUint32(i * 4, t));
  let at = FRONT;
  for (const [key, l] of all) {
    v.setUint32(at, key);
    v.setUint8(at + 4, l.length);
    at += 5;
    for (const [place, d] of l) {
      const lines = Math.min(255, d.m.length);
      v.setUint16(at, place | (Math.min(MANY, lines) << LINES) | (Math.min(3, d.x) << PAID) | (apart(d) ? APART : 0));
      at += 2;
      if (apart(d)) {
        v.setFloat32(at, d.f);
        at += 4;
      }
      if (lines >= MANY) v.setUint8(at++, lines);
      for (const [n, tokens, tao] of d.m.slice(0, lines)) {
        v.setUint16(at, n);
        v.setFloat32(at + 2, tokens);
        v.setFloat32(at + 6, tao);
        at += 10;
      }
    }
  }
  return new Uint8Array(v.buffer);
}
const eight = (x: number): number => Number(x.toPrecision(8));
/** What was packed, all of it or one wallet's (`only`), into a part. Throws when it does not end with the last byte. */
export function unpackPart(b: Uint8Array, only?: number, into: Part = newPart()): Part {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < FRONT) throw new Error("deeds: ends early");
  for (let i = 0; i < TIMES; i++) into.times[i] ||= v.getUint32(i * 4);
  let at = FRONT;
  while (at < b.length) {
    const key = v.getUint32(at);
    const n = v.getUint8(at + 4);
    at += 5;
    const mine = only === undefined || only === key;
    if (mine && !n) into.deeds.set(key, null);
    for (let i = 0; i < n; i++) {
      const head = v.getUint16(at);
      at += 2;
      const f = head & APART ? eight(v.getFloat32(at)) : null;
      if (f !== null) at += 4;
      let lines = (head >> LINES) & MANY;
      if (lines === MANY) lines = v.getUint8(at++);
      if (mine) {
        const m = Array.from({ length: lines }, (_, j): ActLine => [v.getUint16(at + j * 10), eight(v.getFloat32(at + j * 10 + 2)), eight(v.getFloat32(at + j * 10 + 6))]);
        addDeed(into, key, head & PLACES, { f: f ?? byTrades(m), x: (head >> PAID) & 3, m });
      }
      at += lines * 10;
    }
  }
  if (at !== b.length) throw new Error("deeds: ends early");
  return into;
}

/** A day as it is handed out: which blocks were read, and its parts one after the other. */
export function packDay(read: readonly Range[], parts: readonly (readonly [part: number, body: Uint8Array])[]): Uint8Array {
  const front = 2 + read.length * 8;
  const out = new Uint8Array(parts.reduce((s, [, b]) => s + 8 + b.length, front));
  const v = new DataView(out.buffer);
  v.setUint16(0, read.length);
  read.forEach(([from, to], i) => (v.setUint32(2 + i * 8, from), v.setUint32(6 + i * 8, to)));
  let at = front;
  for (const [part, b] of parts) {
    v.setUint32(at, part);
    v.setUint32(at + 4, b.length);
    out.set(b, at + 8);
    at += 8 + b.length;
  }
  return out;
}
/** The parts of a day, as they were put in, and which blocks were read. */
export function partsOf(day: Uint8Array): { read: Range[]; parts: [part: number, body: Uint8Array][] } {
  const v = new DataView(day.buffer, day.byteOffset, day.byteLength);
  const read = Array.from({ length: v.getUint16(0) }, (_, i): Range => [v.getUint32(2 + i * 8), v.getUint32(6 + i * 8)]);
  const parts: [number, Uint8Array][] = [];
  for (let at = 2 + read.length * 8; at < day.length; ) {
    const n = v.getUint32(at + 4);
    parts.push([v.getUint32(at), day.subarray(at + 8, at + 8 + n)]);
    at += 8 + n;
  }
  return { read, parts };
}
/** One wallet's own notes: what it did, by block, and when that was, ms (0: not known); and between which blocks they leave nothing out, the newest first. */
export type Own = { deeds: ReadonlyMap<number, Deed & { t: number }>; told: readonly Range[] };
export const NO_NOTES: Own = { deeds: new Map(), told: [] };
export function ownOf(day: Uint8Array, key: number): Own {
  const { read, parts } = partsOf(day);
  let told = read;
  const deeds = new Map<number, Deed & { t: number }>();
  for (const [part, b] of parts) {
    const first = part * DEED_PART;
    const p = unpackPart(b, key);
    const mine = p.deeds.get(key);
    // a machine's: these four hours are not told
    if (mine === null) told = told.flatMap(([from, to]) => ([[from, Math.min(to, first - 1)], [Math.max(from, first + DEED_PART), to]] as const).filter(([x, y]) => x <= y));
    else
      for (const [place, d] of mine ?? []) {
        const i = Math.floor(place / TIME_EVERY);
        const [was, is] = [p.times[i], p.times[i + 1]];
        // between two times that are known; the chain stood still for hours once, so they are never far apart
        const t = was ? was + (place % TIME_EVERY) * (is ? (is - was) / TIME_EVERY : 12) : 0;
        deeds.set(first + place, { ...d, t: Math.round(t * 1_000) });
      }
  }
  return { deeds, told };
}
/** The notes of several days as one. */
export const joinOwn = (all: readonly Own[]): Own => ({ deeds: new Map(all.flatMap((x) => [...x.deeds])), told: cover([], all.flatMap((x) => x.told)) });

// Which wallets did anything on which day (Dec 31, 2026; Jesus: "What other data can we get to make this website even
// faster"). A day's notes are 200 KB, and a first look at a wallet asked for a week of them, and at the chain what the
// account was at the end of every day before that, to know which ones to ask for. The same days as a list of who did
// something are 4 KB each: it is asked for first, and then nothing but the days the wallet is in.
/** So many days are told in one list. */
export const LIST_DAYS = 32;
/** Three bytes of each wallet. Two in seven hundred share theirs with another one of the same day: a day's notes for nothing. */
const listKey = (key: number): number => key >>> 8;
/** `days`: who did something on each of them (three bytes a wallet, as listOfDay gives them); null: the day was not read to its end. */
export function packList(days: readonly (Iterable<number> | null)[]): Uint8Array {
  const bits = new Map<number, number>();
  let whole = 0;
  days.slice(0, LIST_DAYS).forEach((d, i) => {
    if (!d) return;
    whole |= 1 << i;
    for (const k of d) bits.set(k, (bits.get(k) ?? 0) | (1 << i));
  });
  const all = [...bits].sort((a, b) => a[0] - b[0]);
  const v = new DataView(new ArrayBuffer(4 + all.length * 7));
  v.setUint32(0, whole >>> 0);
  all.forEach(([k, b], i) => {
    v.setUint8(4 + i * 3, k >>> 16);
    v.setUint16(5 + i * 3, k & 0xffff);
    v.setUint32(4 + all.length * 3 + i * 4, b >>> 0);
  });
  return new Uint8Array(v.buffer);
}
/** Who did something on a day, out of its notes. */
export const listOfDay = (day: Uint8Array): number[] => [...new Set(partsOf(day).parts.flatMap(([, b]) => [...unpackPart(b).deeds.keys()].map(listKey)))];
/** What a list says of one wallet: the days (0 to 31) it did something on, and those the list knows of at all. */
export function listedIn(b: Uint8Array, key: number): { did: number[]; whole: number[] } {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = (b.length - 4) / 7;
  if (!Number.isInteger(n) || n < 0) throw new Error("deeds: not a list");
  const daysOf = (bits: number) => Array.from({ length: LIST_DAYS }, (_, i) => i).filter((i) => (bits >>> i) & 1);
  const want = listKey(key);
  let [from, to] = [0, n - 1];
  while (from <= to) {
    const i = (from + to) >> 1;
    const k = v.getUint8(4 + i * 3) * 65_536 + v.getUint16(5 + i * 3);
    if (k === want) return { did: daysOf(v.getUint32(4 + n * 3 + i * 4)), whole: daysOf(v.getUint32(0)) };
    if (k < want) from = i + 1;
    else to = i - 1;
  }
  return { did: [], whole: daysOf(v.getUint32(0)) };
}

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
  if (isWire(day)) return ownOfWire(day, key);
  const { read, parts } = partsOf(day);
  let told = read;
  const deeds = new Map<number, Deed & { t: number }>();
  for (const [part, b] of parts) {
    const p = unpackPart(b, key);
    const mine = p.deeds.get(key);
    if (mine === null) told = untold(told, part);
    else for (const [place, d] of mine ?? []) deeds.set(part * DEED_PART + place, { ...d, t: whenIn(p.times, place) });
  }
  return { deeds, told };
}
/** Without a machine's four hours: what it did then is not told. */
const untold = (told: readonly Range[], part: number): Range[] =>
  told.flatMap(([from, to]) => ([[from, Math.min(to, part * DEED_PART - 1)], [Math.max(from, (part + 1) * DEED_PART), to]] as const).filter(([x, y]) => x <= y));
/** When a block of a part was, ms, between two times that are known; the chain stood still for hours once, so they are never far apart. */
function whenIn(times: readonly number[], place: number): number {
  const i = Math.floor(place / TIME_EVERY);
  const [was, is] = [times[i], times[i + 1]];
  return Math.round((was ? was + (place % TIME_EVERY) * (is ? (is - was) / TIME_EVERY : 12) : 0) * 1_000);
}
/** The notes of several days as one. */
export const joinOwn = (all: readonly Own[]): Own => ({ deeds: new Map(all.flatMap((x) => [...x.deeds])), told: cover([], all.flatMap((x) => x.told)) });

// ---------- on the way to the browser

// A day's notes are 250 KB, and a wallet that trades every day needs a month of them: some four megabytes, which is most of
// what its owner waits for on a phone (Jan 2, 2027; Jesus: "find pain points that are consuming time"). As they are kept
// they hardly pack at all. The same numbers with each kind by itself, and the first bytes of them all before the second
// ones, pack to two thirds of it. Nothing is left out, and it is still the same file for everybody.
/** No day as it is kept begins like this: it says first how many ranges of blocks were read. */
const WIRE = 0xffff;
const isWire = (b: Uint8Array): boolean => b[0] === 0xff && b[1] === 0xff;
/** So many lines stand with the deed itself; of one with more, how many it has comes after. */
const SHORT = 15;
const AT_F = 64;
/** A number in as many bytes as it needs, seven bits each. */
const putNumber = (to: number[], x: number): void => {
  while (x > 127) {
    to.push((x & 127) | 128);
    x = Math.floor(x / 128);
  }
  to.push(x);
};

/** A day (packDay) as it travels. */
export function wireDay(day: Uint8Array): Uint8Array {
  const { read, parts } = partsOf(day);
  const first = parts.length ? parts[0][0] - (parts[0][0] % DAY_PARTS) : 0;
  const times = new Uint32Array(DAY_PARTS * TIMES);
  /** Of each wallet: in which parts it's a machine, and where each of its deeds stands in the day's bytes. */
  const all = new Map<number, { not: number; deeds: [place: number, part: Uint8Array, at: number][] }>();
  for (const [part, b] of parts) {
    const slot = part - first;
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < TIMES; i++) times[slot * TIMES + i] = v.getUint32(i * 4);
    for (let at = FRONT; at < b.length; ) {
      const key = v.getUint32(at);
      const n = v.getUint8(at + 4);
      at += 5;
      const mine = all.get(key) ?? all.set(key, { not: 0, deeds: [] }).get(key)!;
      if (!n) mine.not |= 1 << slot;
      for (let i = 0; i < n; i++) {
        const head = v.getUint16(at);
        mine.deeds.push([slot * DEED_PART + (head & PLACES), b, at]);
        at += 2 + (head & APART ? 4 : 0);
        let lines = (head >> LINES) & MANY;
        if (lines === MANY) lines = b[at++];
        at += lines * 10;
      }
    }
  }
  const [keys, not, count, countTop, place, placeTop, head, many] = Array.from({ length: 8 }, (): number[] => []);
  const fours = (): number[][] => [[], [], [], []];
  const [f, tokens, tao] = [fours(), fours(), fours()];
  const [net, netTop]: number[][] = [[], []];
  let last = 0;
  for (const [key, { not: machine, deeds }] of [...all].sort((a, b) => a[0] - b[0])) {
    putNumber(keys, key - last);
    last = key;
    not.push(machine);
    count.push(deeds.length & 255);
    countTop.push(deeds.length >> 8);
    let was = 0;
    for (const [p, b, from] of deeds.sort((a, c) => a[0] - c[0])) {
      const h = (b[from] << 8) | b[from + 1];
      place.push((p - was) & 255);
      placeTop.push((p - was) >> 8);
      was = p;
      let at = from + 2;
      if (h & APART) for (let j = 0; j < 4; j++) f[j].push(b[at++]);
      let lines = (h >> LINES) & MANY;
      if (lines === MANY) lines = b[at++];
      head.push(Math.min(SHORT, lines) | (((h >> PAID) & 3) << 4) | (h & APART ? AT_F : 0));
      if (lines >= SHORT) many.push(lines);
      for (let i = 0; i < lines; i++, at += 10) {
        netTop.push(b[at]);
        net.push(b[at + 1]);
        for (let j = 0; j < 4; j++) {
          tokens[j].push(b[at + 2 + j]);
          tao[j].push(b[at + 6 + j]);
        }
      }
    }
  }
  const front = new DataView(new ArrayBuffer(8 + read.length * 8 + times.length * 4 + 24));
  front.setUint16(0, WIRE);
  front.setUint16(2, read.length);
  front.setUint32(4, first);
  read.forEach(([from, to], i) => (front.setUint32(8 + i * 8, from), front.setUint32(12 + i * 8, to)));
  times.forEach((t, i) => front.setUint32(8 + read.length * 8 + i * 4, t));
  [not.length, keys.length, head.length, f[0].length, many.length, net.length].forEach((n, i) => front.setUint32(front.byteLength - 24 + i * 4, n));
  const rows = [keys, not, count, countTop, place, placeTop, head, many, ...f, net, netTop, ...tokens, ...tao];
  const out = new Uint8Array(rows.reduce((s, r) => s + r.length, front.byteLength));
  out.set(new Uint8Array(front.buffer));
  let at = front.byteLength;
  for (const r of rows) {
    out.set(r, at);
    at += r.length;
  }
  return out;
}
/** ownOf, of a day as it travels. Throws when it is not whole. */
function ownOfWire(b: Uint8Array, key: number): Own {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ranges = v.getUint16(2);
  const first = v.getUint32(4);
  const read = Array.from({ length: ranges }, (_, i): Range => [v.getUint32(8 + i * 8), v.getUint32(12 + i * 8)]);
  const clock = 8 + ranges * 8;
  const sizes = clock + DAY_PARTS * TIMES * 4;
  const [wallets, keys, deeds, fs, manys, lines] = Array.from({ length: 6 }, (_, i) => v.getUint32(sizes + i * 4));
  let end = sizes + 24;
  const row = (n: number): number => (end += n) - n;
  const [atKeys, atNot, atCount, atCountTop, atPlace, atPlaceTop, atHead, atMany] = [keys, wallets, wallets, wallets, deeds, deeds, deeds, manys].map(row);
  const fours = (n: number) => [n, n, n, n].map(row);
  const atF = fours(fs);
  const [atNet, atNetTop] = [lines, lines].map(row);
  const [atTokens, atTao] = [fours(lines), fours(lines)];
  if (end !== b.length) throw new Error("deeds: ends early");
  const one = new DataView(new ArrayBuffer(4));
  const float = (rows: readonly number[], i: number): number => {
    for (let j = 0; j < 4; j++) one.setUint8(j, b[rows[j] + i]);
    return eight(one.getFloat32(0));
  };
  const own = new Map<number, Deed & { t: number }>();
  let told: readonly Range[] = read;
  // which one of them it is, and how many deeds the ones before it have
  let [k, d] = [0, 0];
  for (let i = 0, at = atKeys; i < wallets; i++) {
    let [x, by] = [0, 1];
    for (; b[at] > 127; by *= 128) x += (b[at++] & 127) * by;
    k += x + b[at++] * by;
    const n = b[atCount + i] + b[atCountTop + i] * 256;
    if (k < key) {
      d += n;
      continue;
    }
    if (k > key) break;
    for (let slot = 0; slot < DAY_PARTS; slot++) if ((b[atNot + i] >> slot) & 1) told = untold(told, first + slot);
    const times = Array.from({ length: DAY_PARTS }, (_, slot) => Array.from({ length: TIMES }, (_, j) => v.getUint32(clock + (slot * TIMES + j) * 4)));
    let [f, many, line, place] = [0, 0, 0, 0];
    for (let j = 0; j < d + n; j++) {
      const head = b[atHead + j];
      let m = head & SHORT;
      if (m === SHORT) m = b[atMany + many++];
      if (j >= d) {
        place += b[atPlace + j] + b[atPlaceTop + j] * 256;
        const acts = Array.from({ length: m }, (_, l): ActLine => [b[atNet + line + l] + b[atNetTop + line + l] * 256, float(atTokens, line + l), float(atTao, line + l)]);
        const [slot, rest] = [Math.floor(place / DEED_PART), place % DEED_PART];
        own.set(first * DEED_PART + place, { f: head & AT_F ? float(atF, f) : byTrades(acts), x: (head >> 4) & 3, m: acts, t: whenIn(times[slot], rest) });
      }
      if (head & AT_F) f++;
      line += m;
    }
    break;
  }
  return { deeds: own, told };
}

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
/** A list as it travels: a third of it to a half (wireDay says why). */
export function wireList(list: Uint8Array): Uint8Array {
  const n = (list.length - 4) / 7;
  const keys: number[] = [];
  let last = 0;
  for (let i = 0; i < n; i++) {
    const k = list[4 + i * 3] * 65_536 + list[5 + i * 3] * 256 + list[6 + i * 3];
    putNumber(keys, k - last);
    last = k;
  }
  const out = new Uint8Array(8 + keys.length + n * 4);
  out.set(list.subarray(0, 4));
  new DataView(out.buffer).setUint32(4, n);
  out.set(keys, 8);
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) out[8 + keys.length + j * n + i] = list[4 + n * 3 + i * 4 + j];
  return out;
}
/** And as it was. Throws when it is not whole. */
export function unwireList(b: Uint8Array): Uint8Array {
  const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(4);
  const bits = b.length - n * 4;
  const out = new Uint8Array(4 + n * 7);
  out.set(b.subarray(0, 4));
  let [at, k] = [8, 0];
  for (let i = 0; i < n; i++) {
    let by = 1;
    for (; b[at] > 127; by *= 128) k += (b[at++] & 127) * by;
    k += b[at++] * by;
    out.set([k >>> 16, (k >>> 8) & 255, k & 255], 4 + i * 3);
    for (let j = 0; j < 4; j++) out[4 + n * 3 + i * 4 + j] = b[bits + j * n + i];
  }
  if (at !== bits) throw new Error("deeds: not a list");
  return out;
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

// The past of the biggest wallets, read once for everybody (Dec 31, 2026; Jesus: "What other data can we get to make this
// website even faster"). Whoever opened a whale had their own browser look for what it paid for each coin: where that was
// before our notes begin (deeds.ts) it took hundreds of questions to the chain, ten seconds to a minute, for every member
// anew. The past never changes, so it came with the site: a wallet's book as the Portfolio's own engine makes it
// (walletBook.ts Kept), and from its last block on the notes say what came after.
//
// One file, the same for everybody: which wallet somebody opens is looked up in their browser and never sent here. Made by
// scripts/build-whale-books.mjs. A book that is old is as right as a new one; what came since only takes a little longer.
// Pure, for the browser and Node alike.
import type { Act, Full, Kept, Look } from "./walletBook.ts";

/** Eight bytes of a wallet's 32 say which one it is. */
const KEY = 16;
export const bookKey = (hex: string): string => hex.slice(0, KEY);

// Like stands with like (Dec 31, 2026): all blocks one after the other, then all amounts, and of each number first the
// highest bytes of all. Packed that is two fifths smaller than one wallet after the other, and nothing is lost. In front
// stands which wallets there are, and how much of each kind each has. Tokens to seven digits; TAO as it is: a thousandth of
// one is a trade. Blocks and times signed as steps from the one before, a time as what it is off twelve seconds a block.
const MARK = 0x53574232;
/** The kinds of things there are: looks, readings, the tokens in those, deeds, the lines in those. */
const KINDS = 5;
/** Each column: what it counts, and its bytes. */
const COLS = [
  [0, 4], [0, 4], [0, 8], // a look: block, times signed, TAO
  [1, 4], [1, 4], [1, 4], [1, 8], [1, 2], // a reading: block, time, times signed, TAO, how many tokens
  [2, 2], [2, 4], // which subnet, how many
  [3, 4], [3, 4], [3, 2], // a deed: block, time, how many lines
  [4, 2], [4, 4], [4, 4], // which subnet, tokens, TAO
] as const;
const ONE = KEY / 2 + KINDS * 4;
const sum = (l: readonly number[]): number => l.reduce((s, x) => s + x, 0);
const countOf = (k: Kept): number[] => [k.looks.length, k.fulls.length, sum(k.fulls.map((r) => r.h.length)), k.acts.length, sum(k.acts.map((a) => a.m.length))];
const offTwelve = (t: number, b: number): number => Math.round(t / 1_000) - b * 12;

export function packBooks(books: Iterable<readonly [key: string, book: Kept]>): Uint8Array {
  const all = [...books];
  const counts = all.map(([, k]) => countOf(k));
  const total = Array.from({ length: KINDS }, (_, i) => sum(counts.map((c) => c[i])));
  const out = new Uint8Array(8 + all.length * ONE + sum(COLS.map(([kind, size]) => total[kind] * size)));
  const v = new DataView(out.buffer);
  v.setUint32(0, MARK);
  v.setUint32(4, all.length);
  all.forEach(([key], i) => {
    for (let j = 0; j < KEY / 2; j++) out[8 + i * ONE + j] = parseInt(key.slice(j * 2, j * 2 + 2), 16);
    counts[i].forEach((c, j) => v.setUint32(8 + i * ONE + KEY / 2 + j * 4, c));
  });
  const cell = new DataView(new ArrayBuffer(8));
  const starts = startsOf(total, all.length);
  const done = COLS.map(() => 0);
  const put = (col: number, x: number) => {
    const [kind, size] = COLS[col];
    if (size === 8) cell.setFloat64(0, x);
    else if (REAL.has(col)) cell.setFloat32(0, x);
    else if (size === 4) cell.setUint32(0, x >>> 0);
    else cell.setUint16(0, x);
    for (let j = 0; j < size; j++) out[starts[col] + j * total[kind] + done[col]] = cell.getUint8(j);
    done[col]++;
  };
  for (const [, k] of all) {
    let [b, x] = [0, 0];
    for (const l of k.looks) {
      put(0, l[0] - b);
      put(1, l[1] - x);
      put(2, l[2]);
      [b, x] = l;
    }
    [b, x] = [0, 0];
    for (const r of k.fulls) {
      put(3, r.b - b);
      put(4, offTwelve(r.t, r.b));
      put(5, r.x - x);
      put(6, r.f);
      put(7, r.h.length);
      [b, x] = [r.b, r.x];
      for (const [n, y] of r.h) {
        put(8, n);
        put(9, y);
      }
    }
    b = 0;
    for (const a of k.acts) {
      put(10, a.b - b);
      put(11, a.t ? offTwelve(a.t, a.b) : 0);
      put(12, a.m.length);
      b = a.b;
      for (const [n, by, tao] of a.m) {
        put(13, n);
        put(14, by);
        put(15, tao);
      }
    }
  }
  return out;
}
/** The columns that hold fractions in four bytes. */
const REAL: ReadonlySet<number> = new Set([9, 14, 15]);
/** Where each column begins. */
function startsOf(total: readonly number[], wallets: number): number[] {
  let at = 8 + wallets * ONE;
  return COLS.map(([kind, size]) => (at += total[kind] * size) - total[kind] * size);
}

const eight = (x: number): number => Number(x.toPrecision(8));
/** One wallet's book out of the file; null: it isn't in there, or this is no such file. Throws when the file ends early. */
export function bookOf(file: Uint8Array, key: string): Kept | null {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < 8 || v.getUint32(0) !== MARK) return null;
  const wallets = v.getUint32(4);
  const want = [parseInt(key.slice(0, 8), 16), parseInt(key.slice(8, 16), 16)];
  const total = Array.from({ length: KINDS }, () => 0);
  let before: number[] | null = null;
  let mine: number[] = [];
  for (let i = 0; i < wallets; i++) {
    const at = 8 + i * ONE;
    const counts = Array.from({ length: KINDS }, (_, j) => v.getUint32(at + KEY / 2 + j * 4));
    if (!before && v.getUint32(at) === want[0] && v.getUint32(at + 4) === want[1]) [before, mine] = [[...total], counts];
    counts.forEach((c, j) => (total[j] += c));
  }
  if (!before) return null;
  const starts = startsOf(total, wallets);
  if (file.length < starts[COLS.length - 1] + total[KINDS - 1] * 4) throw new Error("the file ends early");
  const cell = new DataView(new ArrayBuffer(8));
  const done = COLS.map(([kind]) => before[kind]);
  const get = (col: number): number => {
    const [kind, size] = COLS[col];
    for (let j = 0; j < size; j++) cell.setUint8(j, file[starts[col] + j * total[kind] + done[col]]);
    done[col]++;
    return size === 8 ? cell.getFloat64(0) : REAL.has(col) ? eight(cell.getFloat32(0)) : size === 4 ? cell.getInt32(0) : cell.getUint16(0);
  };
  const many = <T>(n: number, one: () => T): T[] => Array.from({ length: n }, one);
  const [looks, fulls, , acts] = mine;
  let [b, x] = [0, 0];
  const book: Kept = {
    looks: many(looks, (): Look => [(b += get(0)), (x += get(1)), get(2)]),
    fulls: ((b = x = 0), many(fulls, (): Full => {
      b += get(3);
      const r = { b, t: (get(4) + b * 12) * 1_000, x: (x += get(5)), f: get(6) };
      return { ...r, h: many(get(7), () => [get(8), get(9)] as const) };
    })),
    acts: ((b = 0), many(acts, (): Act => {
      b += get(10);
      const off = get(11);
      return { b, ...(off ? { t: (off + b * 12) * 1_000 } : {}), m: many(get(12), () => [get(13), get(14), get(15)] as const) };
    })),
  };
  return book;
}

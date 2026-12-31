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

// Of each wallet: its key, how long its book is, then how many looks, readings and deeds; a look in 16 bytes (block, times
// signed, TAO), a reading in 22 and six for each token, a deed in ten and ten for each line. TAO as it is: a thousandth of
// one is a trade. Tokens to seven digits.
const sizeOf = (k: Kept): number => 6 + k.looks.length * 16 + k.fulls.reduce((s, r) => s + 22 + r.h.length * 6, 0) + k.acts.reduce((s, a) => s + 10 + a.m.length * 10, 0);
const HEAD = KEY / 2 + 4;

export function packBooks(books: Iterable<readonly [key: string, book: Kept]>): Uint8Array {
  const all = [...books];
  const v = new DataView(new ArrayBuffer(all.reduce((s, [, k]) => s + HEAD + sizeOf(k), 0)));
  let at = 0;
  const u16 = (x: number) => (v.setUint16(at, x), (at += 2));
  const u32 = (x: number) => (v.setUint32(at, x), (at += 4));
  const f32 = (x: number) => (v.setFloat32(at, x), (at += 4));
  const f64 = (x: number) => (v.setFloat64(at, x), (at += 8));
  for (const [key, k] of all) {
    for (let i = 0; i < KEY; i += 2) v.setUint8(at++, parseInt(key.slice(i, i + 2), 16));
    u32(sizeOf(k));
    u16(k.looks.length);
    u16(k.fulls.length);
    u16(k.acts.length);
    for (const [b, x, f] of k.looks) {
      u32(b);
      u32(x);
      f64(f);
    }
    for (const r of k.fulls) {
      u32(r.b);
      u32(Math.round(r.t / 1_000));
      u32(r.x);
      f64(r.f);
      u16(r.h.length);
      for (const [n, x] of r.h) {
        u16(n);
        f32(x);
      }
    }
    for (const a of k.acts) {
      u32(a.b);
      u32(Math.round((a.t ?? 0) / 1_000));
      u16(a.m.length);
      for (const [n, by, tao] of a.m) {
        u16(n);
        f32(by);
        f32(tao);
      }
    }
  }
  return new Uint8Array(v.buffer);
}

const eight = (x: number): number => Number(x.toPrecision(8));
/** One wallet's book out of the file; null: it isn't in there. Throws when the file ends early. */
export function bookOf(file: Uint8Array, key: string): Kept | null {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const want = [parseInt(key.slice(0, 8), 16), parseInt(key.slice(8, 16), 16)];
  let at = 0;
  while (at < file.length) {
    const mine = v.getUint32(at) === want[0] && v.getUint32(at + 4) === want[1];
    const size = v.getUint32(at + 8);
    at += HEAD;
    if (!mine) {
      at += size;
      continue;
    }
    const u16 = () => v.getUint16((at += 2) - 2);
    const u32 = () => v.getUint32((at += 4) - 4);
    const f32 = () => eight(v.getFloat32((at += 4) - 4));
    const f64 = () => v.getFloat64((at += 8) - 8);
    const many = <T>(n: number, one: () => T): T[] => Array.from({ length: n }, one);
    const [looks, fulls, acts] = [u16(), u16(), u16()];
    return {
      looks: many(looks, (): Look => [u32(), u32(), f64()]),
      fulls: many(fulls, (): Full => {
        const r = { b: u32(), t: u32() * 1_000, x: u32(), f: f64() };
        return { ...r, h: many(u16(), () => [u16(), f32()] as const) };
      }),
      acts: many(acts, (): Act => {
        const [b, t] = [u32(), u32() * 1_000];
        return { b, ...(t ? { t } : {}), m: many(u16(), () => [u16(), f32(), f32()] as const) };
      }),
    };
  }
  return null;
}

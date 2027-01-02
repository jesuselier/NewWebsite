// Every subnet's minutes, for the Terminal's 1m chart (Jesus, Jan 1, 2027: "scrolling on the timeline takes some time to
// load on the 1m"). Pure. Until then a member's browser read each older minute of its subnet from Bittensor's archive
// node, two calls a minute of chart, from a reader that is lent some 95 a minute: 3 to 9 seconds a drag. Now they are
// ours: the clock that comes every twelve minutes reads the blocks since the last time, once for all subnets
// (sources-minutes.ts), and a chart asks for its subnet's in one small answer. The newest the browser still reads itself
// (terminal/_components/fine.ts): the light node has the last 45 minutes, in about a second.
//
// A block is made every twelve seconds, five to a minute, and each has its own place in an hour's row. So a candle's
// high and low are the pool's own prices at real blocks, and it opens where the one before it closed. What was traded in
// a minute is the rise of the pool's counter from the last block before it to the last block in it.
import { KEY, subnetKey, uintLE } from "./burnsLive.ts";
import { PRICES_CALL } from "./live.ts";
import { VOLUME } from "./fineCandles.ts";
import { MINUTE, packVol, unpackVol } from "./subnetCandles.ts";

const SLOT = 12_000;
const IN_MINUTE = MINUTE / SLOT;
/** Characters a minute has in a row: five prices, and one amount. */
const ONE = 4;
const [PX, VX] = [ONE * IN_MINUTE, 2];
/** So many hours are kept. */
export const KEEP_H = 50;

/** One number for each subnet: its price in TAO, or all TAO traded in its pool so far. */
export type Each = readonly (readonly [n: number, tao: number])[];
/** One minute (by its number since 1970): every subnet's price at each of its blocks by their places (null: no block was made there), and the counters at the last one. */
export type MinuteRead = { m: number; p: readonly (Each | null)[]; c: Each };
/** Where the reading stands: the last block of a minute, and the counters there. */
export type Mark = { b: number; c: Each };

/** The runtime's list of every subnet's price (live.ts says how it is packed), root left out; null: anything else. */
export function pricesOf(hex: unknown): Each | null {
  if (typeof hex !== "string" || !/^0x(?:[0-9a-f]{2})+$/.test(hex)) return null;
  const at = (i: number) => parseInt(hex.slice(2 + i * 2, 4 + i * 2), 16);
  const size = [1, 2, 4][at(0) & 3];
  if (!size || hex.length < 2 + size * 2) return null;
  let n = 0;
  for (let i = size - 1; i >= 0; i--) n = n * 256 + at(i);
  if (hex.length !== 2 + (size + Math.floor(n / 4) * 10) * 2) return null;
  const out: [number, number][] = [];
  for (let k = size; 2 + k * 2 < hex.length; k += 10) {
    let rao = 0;
    for (let i = 9; i >= 2; i--) rao = rao * 256 + at(k + i);
    const net = at(k) + at(k + 1) * 256;
    if (net && rao) out.push([net, rao / 1e9]);
  }
  return out.length ? out : null;
}

// A price in four characters, on a log scale from a ten millionth of a TAO to 100: exact to 0.0001%. The three of the
// other rows (subnetCandles.ts) are 0.008% apart, and a quiet pool moves no more than that in ten minutes: its candles
// would have gone up in steps.
const A = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const LOW = Math.log(1e-7);
const STEP = (Math.log(100) - LOW) / (64 ** ONE - 1);
const packFine = (p: number): string => {
  const n = Math.min(64 ** ONE - 1, Math.max(0, Math.round((Math.log(p) - LOW) / STEP)));
  return A[n >> 18] + A[(n >> 12) & 63] + A[(n >> 6) & 63] + A[n & 63];
};
const unpackFine = (s: string, at: number): number | null => {
  let n = 0;
  for (let i = at; i < at + ONE; i++) {
    const d = s[i] === undefined ? -1 : A.indexOf(s[i]);
    if (d < 0) return null;
    n = n * 64 + d;
  }
  return Number(Math.exp(LOW + STEP * n).toPrecision(8));
};

export type Call = [method: string, params: unknown[]];
/** Calls in one request, their answers in order; throws when one of them has none. */
export type Ask = (calls: Call[]) => Promise<unknown[]>;
/** Calls in one request at most, and blocks whose counters are asked for in one. */
const [CALLS, ENDS] = [48, 10];

/**
 * The whole minutes after `mark` up to the block `tip`, oldest first, and where that leaves it. Without a mark (or from
 * one older than `most` blocks, which the node may have forgotten) it begins at the first whole minute the node still has.
 */
export async function readMinutes(ask: Ask, mark: Mark | null, tip: number, most: number): Promise<{ reads: MinuteRead[]; before: Each; mark: Mark } | null> {
  const from = mark && mark.b >= tip - most && mark.b < tip ? mark : null;
  const b0 = from ? from.b + 1 : tip - most + 1;
  const names: string[] = [];
  for (let b = b0; b <= tip; b += 100) {
    const [got] = await ask([["chain_getBlockHash", [Array.from({ length: Math.min(100, tip - b + 1) }, (_, i) => b + i)]]]);
    if (!Array.isArray(got) || got.some((x) => typeof x !== "string")) throw new Error("minutes: a block without a name");
    names.push(...(got as string[]));
  }
  const blocks: { b: number; name: string; t: number; p: Each }[] = [];
  for (let i = 0; i < names.length; i += CALLS / 2) {
    const part = names.slice(i, i + CALLS / 2);
    const got = await ask(part.flatMap((name): Call[] => [["state_call", [PRICES_CALL, "0x", name]], ["state_getStorage", [KEY.now, name]]]));
    part.forEach((name, k) => {
      const [p, t] = [pricesOf(got[2 * k]), Number(uintLE(got[2 * k + 1] as string) ?? NaN)];
      if (!p || !(t > 0)) throw new Error(`minutes: block ${b0 + i + k} did not read`);
      blocks.push({ b: b0 + i + k, name, t, p });
    });
  }
  const minute = (x: { t: number }) => Math.floor(x.t / MINUTE);
  // the last block of a minute: the next one is another minute's
  const ends = blocks.filter((x, i) => i + 1 < blocks.length && minute(blocks[i + 1]) > minute(x));
  if (!ends.length) return null;
  const keys = new Map(blocks.at(-1)!.p.map(([n]) => [subnetKey(VOLUME, n), n]));
  const counts: Each[] = [];
  for (let i = 0; i < ends.length; i += ENDS) {
    const got = await ask(ends.slice(i, i + ENDS).map((x): Call => ["state_queryStorageAt", [[...keys.keys()], x.name]]));
    for (const x of got as { changes?: [string, string | null][] }[][]) {
      const set = x?.[0]?.changes;
      if (!Array.isArray(set)) throw new Error("minutes: no counters");
      counts.push(set.flatMap(([k, v]): [number, number][] => (keys.has(k) ? [[keys.get(k)!, Number(uintLE(v) ?? 0) / 1e9]] : [])));
    }
  }
  const reads = ends.map((end, i): MinuteRead => {
    const p: (Each | null)[] = Array.from({ length: IN_MINUTE }, () => null);
    for (const x of blocks) if (minute(x) === minute(end)) p[Math.floor((x.t % MINUTE) / SLOT)] = x.p;
    return { m: minute(end), p, c: counts[i] };
  });
  const last = { b: ends.at(-1)!.b, c: counts.at(-1)! };
  // the first one of all may have begun before the first block read
  return from ? { reads, before: from.c, mark: last } : { reads: reads.slice(1), before: counts[0], mark: last };
}

// ---------- an hour of one subnet, as it is kept: "<300 prices>|<60 amounts>", blank where nothing is known

const HOUR_P = 60 * PX;
const HOUR_V = 60 * VX;
/** A row's name among the others. */
export const rowName = (n: number, hour: number): string => `${n}:${hour}`;
const open = (row: string | null | undefined): [p: string, v: string] => {
  const [p = "", v = ""] = (row ?? "").split("|");
  return [p.padEnd(HOUR_P), v.padEnd(HOUR_V)];
};
const shut = (p: string, v: string): string => `${p.trimEnd()}|${v.trimEnd()}`;

/** The rows `reads` touch, with them put in: `has` gives a row as it was. */
export function putIn(has: (name: string) => string | null | undefined, reads: readonly MinuteRead[], before: Each): Map<string, string> {
  const rows = new Map<string, [p: string[], v: string[]]>();
  const row = (n: number, hour: number) => {
    const name = rowName(n, hour);
    let r = rows.get(name);
    if (!r) {
      const [p, v] = open(has(name));
      rows.set(name, (r = [p.match(/.{4}/g)!, v.match(/../g)!]));
    }
    return r;
  };
  let was = new Map(before);
  for (const { m, p, c } of reads) {
    const [hour, i] = [Math.floor(m / 60), m % 60];
    p.forEach((list, k) => {
      for (const [n, x] of list ?? []) row(n, hour)[0][i * IN_MINUTE + k] = packFine(x);
    });
    const now = new Map(c);
    for (const [n, x] of now) if (was.has(n) && x >= was.get(n)!) row(n, hour)[1][i] = packVol(x - was.get(n)!);
    was = now;
  }
  return new Map([...rows].map(([name, [p, v]]) => [name, shut(p.join(""), v.join(""))]));
}

/** One subnet's minutes from the minute `from` on, as a browser gets them: five prices and one amount each. */
export type Minutes = { from: number; p: string; v: string };
/** Its hours from `hour` on in one row; where a minute of `rows` is blank, what `older` has. Null: nothing is known. */
export function joinHours(hour: number, rows: readonly (string | null | undefined)[], older: readonly (string | null | undefined)[] = []): Minutes | null {
  let [p, v] = ["", ""];
  rows.forEach((row, h) => {
    const [[p1, v1], [p0, v0]] = [open(row), open(older[h])];
    for (let i = 0; i < 60; i++) {
      const own = p1.slice(i * PX, (i + 1) * PX);
      const [a, b] = own.trim() ? [own, v1] : [p0.slice(i * PX, (i + 1) * PX), v0];
      p += a;
      v += b.slice(i * VX, (i + 1) * VX);
    }
  });
  const a = Math.floor((p.length - p.trimStart().length) / PX);
  const z = Math.ceil(p.trimEnd().length / PX);
  return z > a ? { from: hour * 60 + a, p: p.slice(a * PX, z * PX), v: v.slice(a * VX, z * VX) } : null;
}

/** The prices in it with their times, oldest first, and what was traded in each minute (by when it began, ms), none of it from before `first`. */
export function unpackMinutes({ from, p, v }: Minutes, first: number): { points: { t: number; p: number }[]; sold: Map<number, number> } {
  const points: { t: number; p: number }[] = [];
  const sold = new Map<number, number>();
  for (let i = 0; ONE * i < p.length; i++) {
    const [t, x] = [from * MINUTE + i * SLOT, unpackFine(p, ONE * i)];
    if (x !== null && t >= first) points.push({ t, p: x });
  }
  for (let i = 0; 2 * i < v.length; i++) {
    const [t, x] = [(from + i) * MINUTE, unpackVol(v, i)];
    if (x !== null && t >= first) sold.set(t, x);
  }
  return { points, sold };
}

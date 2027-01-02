// Each subnet's own last trades, further back than the live tape goes (Jesus, Dec 29, 2026: "a recent trades tab for the
// subnet that's loaded"). The live tape starts six minutes back, and most subnets trade a few times an hour: so our server
// reads the past day's blocks once for every member (sources-trades.ts) and keeps each subnet's newest trades; the
// member's browser adds what it hears after that. Pure, for the browser and Node alike.
import type { Trade } from "./tape.ts";

const BLOCK_MS = 12_000;
/** A day of blocks. */
export const DAY_BLOCKS = 7_200;
/** The most trades kept for one subnet, and the least one counts for, TAO: under it are the thousands that move next to nothing. */
export const BOOK_MOST = 100;
export const BOOK_MIN_TAO = 0.1;

/** A trade as it is kept and sent: its block, its place in it and a 0 (its id; it told a swap's halves apart until Dec 29, 2026), s, the wallet's 32 bytes in base 64, 1: bought, TAO. */
export type Slim = [block: number, at: number, half: number, s: number, w: string, buy: 0 | 1, tao: number];
export function slimOf(t: Trade): Slim {
  const [, at, half] = t.id.split("-").map(Number);
  let raw = "";
  for (let i = 0; i < t.w.length; i += 2) raw += String.fromCharCode(parseInt(t.w.slice(i, i + 2), 16));
  return [t.block, at, half, Math.round(t.ts / 1_000), btoa(raw).replace(/=+$/, ""), t.buy ? 1 : 0, Number(t.tao.toPrecision(5))];
}
export function tradeOf([block, at, half, s, w, buy, tao]: Slim, n: number): Trade {
  const hex = Array.from(atob(w), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  return { id: `${block}-${at}-${half}`, block, ts: s * 1_000, w: hex, n, buy: buy === 1, tao };
}

/** The newest first, each once, and no more than are kept. */
export function mergeBook(have: readonly Slim[], more: readonly Slim[]): Slim[] {
  const by = new Map([...have, ...more].map((t) => [`${t[0]}-${t[1]}-${t[2]}`, t]));
  return [...by.values()].sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]).slice(0, BOOK_MOST);
}

/** A trade of any subnet that is news by its size (the Terminal's News tile): kept in a list of its own from this much, TAO. */
export const BIG_TAO = 50;
export const BIG_MOST = 300;
export type Big = [n: number, ...Slim];
/** The newest first, each once. */
export function mergeBig(have: readonly Big[], more: readonly Big[]): Big[] {
  const by = new Map([...have, ...more].map((t) => [`${t[1]}-${t[2]}-${t[3]}`, t]));
  return [...by.values()].sort((a, b) => b[1] - a[1] || b[2] - a[2]).slice(0, BIG_MOST);
}

/** The blocks that were read, as ranges with both ends in them, the newest first. */
export type Range = readonly [from: number, to: number];
export function cover(read: readonly Range[], more: readonly Range[]): Range[] {
  const out: [number, number][] = [];
  for (const [from, to] of [...read, ...more].sort((a, b) => b[1] - a[1])) {
    const last = out[out.length - 1];
    if (last && to >= last[0] - 1) last[0] = Math.min(last[0], from);
    else out.push([from, to]);
  }
  return out;
}
/** The newest blocks that were not read yet, at most `most` of them and no older than `back` blocks; null: all of them were. */
export function nextHole(read: readonly Range[], head: number, back: number, most: number): Range | null {
  const [first, second] = read;
  const least = head - back + 1;
  const to = !first || first[1] < head ? head : first[0] - 1;
  const under = !first ? 0 : first[1] < head ? first[1] : (second?.[1] ?? 0);
  return to < least ? null : [Math.max(least, under + 1, to - most + 1), to];
}

/**
 * What a node gives of these blocks: those it refuses are asked for again after each of the `rests` (`rest` says whether
 * there is time for one). An answer that does not come at all is one that refused them all; when none came, its error is thrown.
 */
export async function askTill<T>(
  ask: (blocks: readonly number[]) => readonly (Promise<readonly (readonly [number, T])[]> | readonly (readonly [number, T])[])[],
  blocks: readonly number[],
  rests: readonly number[],
  rest: (ms: number) => Promise<boolean>,
): Promise<Map<number, T>> {
  const got = new Map<number, T>();
  let why: unknown = null;
  for (let i = 0; ; i++) {
    const parts = await Promise.allSettled(ask(blocks.filter((n) => !got.has(n))));
    for (const p of parts) {
      if (p.status === "rejected") why = p.reason;
      else for (const [n, t] of p.value) got.set(n, t);
    }
    if (got.size >= blocks.length || i >= rests.length || !(await rest(rests[i]))) break;
  }
  if (!got.size) throw why ?? new Error("trades: no block was read");
  return got;
}

/** What our server says about one subnet: its trades from block `from` to `block`, none missing between; `at`: when `block` was, ms. `more`: earlier blocks are still being read; `late`: the newest ones aren't in it. */
export type Book = { block: number; at: number; from: number; more: boolean; late: boolean; trades: Slim[] };

/**
 * One subnet's trades: the server's and the live tape's as one list, and since when none is missing. The two overlap by
 * minutes; when they don't (the tab was away for long, or the server told what it knew at once), nothing that stands there
 * goes while it is asked for the blocks between (`asking`). Once it is not, only the tape's count. A tape that is not
 * `ready` still waits for its own first minutes: where it begins says nothing yet.
 */
export function joinTrades(book: Book | null, tape: { trades: readonly Trade[]; since: number | null; ready: boolean }, n: number, asking = false): { trades: Trade[]; since: number | null; /** The server's end before the tape begins. */ apart: boolean } {
  const mine = tape.trades.filter((t) => t.n === n && t.tao >= BOOK_MIN_TAO);
  const apart = book !== null && tape.ready && tape.since !== null && book.at < tape.since - 2 * BLOCK_MS;
  if (!book || (apart && !asking)) return { trades: mine, since: tape.since, apart };
  const heard = new Set(mine.map((t) => t.id));
  const trades = [...mine, ...book.trades.map((t) => tradeOf(t, n)).filter((t) => !heard.has(t.id))].sort((a, b) => b.block - a.block);
  // a full list goes back to its last trade, not to the first block read
  const from = book.trades.length < BOOK_MOST ? book.at - (book.block - book.from) * BLOCK_MS : book.trades[BOOK_MOST - 1][3] * 1_000;
  return { trades, since: from, apart };
}

// ---------- where the site's store has them

/** The fourth: the third had no moves from one subnet to another in it (Dec 31, 2026), so the day is read once more. The lists before go by themselves after three days. */
export const BOOK = "trades-4";
/** The locks made since the file of them was (sources-locks.ts). They are the only thing here that is older than a day: when `BOOK` gets another name, that file is made again. */
export const LOCKS = "locks";

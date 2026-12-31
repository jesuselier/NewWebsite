import "server-only";
import { BT_ARCHIVE, createRpc, type Rpc } from "./sources";
import { codesNow, readBlocks } from "./sources-tape";
import { mergeShifts, shiftsOf, type Shift } from "./rotation";
import { storeOpen, storeRun } from "./store";
import { BIG_TAO, BOOK_MIN_TAO, DAY_BLOCKS, cover, mergeBig, mergeBook, nextHole, slimOf, type Big, type Book, type Range, type Slim } from "./tradeBook";

// Every subnet's trades of the past day (Dec 29, 2026; tradeBook.ts says why). A block is read once, for all members: its
// trades go to the site's store, one field a subnet, beside the ranges of blocks that were read. The newest blocks are read
// before anything else, so an answer is up to date after some three seconds even when nobody was here for a night; the
// hours before are read once the answer is on its way, from the newest back, until the past day is whole.
//
// The chain's archive node answers 50 blocks in 3 to 4 s (2 MB, measured): two such reads at a time, one server at once.

/** The fourth: the third had no moves from one subnet to another in it (Dec 31, 2026), so the day is read once more. The lists before go by themselves after three days. */
const BOOK = "trades-4";
/** The big trades of every subnet, in a field beside theirs. */
const BIG = "big";
/** Every move from one subnet to another (rotation.ts). */
const SHIFTS = "shifts";
const LOCK = "trades:lock";
/** The newest blocks may still be replaced by others. */
const SETTLE = 3;
/** Read before the answer goes out when the last read is older than this: the browser's own list starts 30 blocks back. */
const BEHIND = 20;
/** Blocks in some 18 minutes. */
const LATE = 90;
const PART = 100;
const KEEP_S = 3 * 86_400;
const BLOCK_MS = 12_000;

type State = { read: Range[]; /** When the newest block read was, ms. */ at: number };
const parse = <T>(text: unknown): T | null => (typeof text === "string" ? (JSON.parse(text) as T) : null);
const behind = (s: State | null): number => (s ? (Date.now() - s.at) / BLOCK_MS : Infinity);
/** Whether the past day is there without a hole. */
const whole = (s: State): boolean => s.read[0][1] - s.read[0][0] >= DAY_BLOCKS - PART;

async function readPart(rpc: Rpc, [from, to]: Range, was: State | null, codes: Awaited<ReturnType<typeof codesNow>>): Promise<State> {
  const blocks = Array.from({ length: to - from + 1 }, (_, i) => to - i);
  const ask = async (ns: readonly number[]) => (await Promise.all([ns.slice(0, 50), ns.slice(50)].map((part) => (part.length ? readBlocks(rpc, part, codes) : [])))).flat().map((b) => [b.block, b] as const);
  const got = new Map(await ask(blocks));
  const left = blocks.filter((n) => !got.has(n));
  if (!got.size) throw new Error("trades: no block was read");
  // one the node would not give is asked for once more, and then let go: the hours before it wait behind it
  if (left.length) {
    for (const [n, b] of await ask(left)) got.set(n, b);
    const lost = left.filter((n) => !got.has(n));
    if (lost.length > 3) throw new Error(`trades: the node refused ${lost.length} blocks`);
    if (lost.length) console.warn(`[hub] trades: no events of ${lost.length} blocks`);
  }
  const by = new Map<number, Slim[]>();
  const big: Big[] = [];
  const shifts = [...got.values()].flatMap((b) => shiftsOf(b.trades));
  for (const b of got.values()) {
    for (const t of b.trades) {
      if (t.tao >= BOOK_MIN_TAO) by.set(t.n, [...(by.get(t.n) ?? []), slimOf(t)]);
      if (t.tao >= BIG_TAO) big.push([t.n, ...slimOf(t)]);
    }
  }
  const newest = Math.max(...got.keys());
  const at = newest > (was?.read[0][1] ?? 0) ? (got.get(newest)!.ts ?? Date.now() - (to - newest + SETTLE) * BLOCK_MS) : was!.at;
  const state: State = { read: cover(was?.read ?? [], [[from, to]]).slice(0, 40), at };
  const ns = [...by.keys()];
  const [had] = (ns.length ? await storeRun([["HMGET", BOOK, ...ns, BIG, SHIFTS]]) : [[]]) as [unknown[]];
  const fields = ns.flatMap((n, i) => [n, JSON.stringify(mergeBook(parse<Slim[]>(had[i]) ?? [], by.get(n)!))]);
  if (big.length) fields.push(BIG, JSON.stringify(mergeBig(parse<Big[]>(had[ns.length]) ?? [], big)));
  if (shifts.length) fields.push(SHIFTS, JSON.stringify(mergeShifts(parse<Shift[]>(had[ns.length + 1]) ?? [], shifts, newest - DAY_BLOCKS)));
  await storeRun([["HSET", BOOK, "state", JSON.stringify(state), ...fields], ["EXPIRE", BOOK, KEEP_S]]);
  return state;
}

/** Reads the blocks nobody read yet, the newest first, until `until` or for so many parts. One server at a time; the others go without. */
async function grow(until: number, parts = Infinity): Promise<void> {
  // held for as long as this can take: two at once each lose what the other wrote
  const [mine] = await storeRun([["SET", LOCK, 1, "NX", "EX", Math.max(60, Math.ceil((until - Date.now()) / 1_000) + 10)]]);
  if (mine !== "OK") return;
  try {
    const rpc = createRpc({ urls: [BT_ARCHIVE], gapMs: 0, deadline: until });
    const [codes, [header], [was]] = await Promise.all([codesNow(), rpc.batch([["chain_getHeader", []]]) as Promise<[{ number: string }]>, storeRun([["HGET", BOOK, "state"]])]);
    const head = parseInt(header.number, 16) - SETTLE;
    let state = parse<State>(was);
    for (let i = 0; i < parts; i++) {
      const hole = nextHole(state?.read ?? [], head, DAY_BLOCKS, PART);
      // a part takes some four seconds
      if (!hole || until - Date.now() < 8_000) return;
      state = await readPart(rpc, hole, state, codes);
    }
  } finally {
    await storeRun([["DEL", LOCK]]).catch(() => null);
  }
}

const answers = async (n: number): Promise<[State | null, Slim[]]> => {
  const [[state, list]] = (await storeRun([["HMGET", BOOK, "state", n]])) as [[unknown, unknown]];
  return [parse<State>(state), parse<Slim[]>(list) ?? []];
};

/** One subnet's trades, the newest blocks read first when the last read is some minutes old. */
export async function bookOf(n: number): Promise<Book> {
  if (!storeOpen) throw new Error("trades: no store");
  let [state, list] = await answers(n);
  if (behind(state) > BEHIND) {
    await grow(Date.now() + 14_000, 1).catch((e) => console.warn(`[hub] trades: ${(e as Error)?.message}`));
    [state, list] = await answers(n);
  }
  if (!state) throw new Error("trades: nothing read yet");
  const [from, block] = state.read[0];
  return { block, at: state.at, from, more: !whole(state), trades: list.filter((t) => t[0] >= from) };
}

/** The past day's big trades of every subnet, as they were read last; `late`: longer ago than the clock's work goes. */
export async function bigTrades(): Promise<{ big: Big[]; late: boolean }> {
  if (!storeOpen) return { big: [], late: false };
  const [[state, list]] = (await storeRun([["HMGET", BOOK, "state", BIG]])) as [[unknown, unknown]];
  const day = Date.now() / 1_000 - 86_400;
  return { big: (parse<Big[]>(list) ?? []).filter((t) => t[4] >= day), late: behind(parse<State>(state)) > LATE };
}

/** The past day's moves from one subnet to another, as they were read last, and since when no block is missing; null: nothing read yet. */
export async function dayShifts(): Promise<{ shifts: Shift[]; at: number; from: number } | null> {
  if (!storeOpen) return null;
  const [[text, list]] = (await storeRun([["HMGET", BOOK, "state", SHIFTS]])) as [[unknown, unknown]];
  const state = parse<State>(text);
  if (!state) return null;
  const [first, block] = state.read[0];
  const least = Math.max(first, block - DAY_BLOCKS);
  return { shifts: (parse<Shift[]>(list) ?? []).filter((s) => s[0] >= least), at: state.at, from: state.at - (block - least) * BLOCK_MS };
}

/** The hours before, until `until`: after an answer, and with the clock's work. Never throws. */
export async function growBook(until: number): Promise<void> {
  if (storeOpen) await grow(until).catch((e) => console.warn(`[hub] trades: ${(e as Error)?.message}`));
}

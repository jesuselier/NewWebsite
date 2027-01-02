import "server-only";
import { within } from "./cached";
import { BT_ARCHIVE, createRpc, type Rpc } from "./sources";
import { TIME_EVERY } from "./deeds";
import { clerk, type Clerk, type Notes } from "./sources-deeds";
import { LOCK_TAO, mergeLocks, type NewLock } from "./locks";
import { codesNow, readOld, whalesNow } from "./sources-tape";
import { mergeShifts, shiftsOf, type Shift } from "./rotation";
import { addressFrom } from "./ss58";
import { storeOpen, storeRun } from "./store";
import { locksIn, type Locked } from "./tape";
import { BIG_TAO, BOOK, BOOK_MIN_TAO, DAY_BLOCKS, LOCKS, askTill, cover, mergeBig, mergeBook, nextHole, slimOf, type Big, type Book, type Range, type Slim } from "./tradeBook";

// Every subnet's trades of the past day (Dec 29, 2026; tradeBook.ts says why). A block is read once, for all members: its
// trades go to the site's store, one field a subnet, beside the ranges of blocks that were read. The newest blocks are read
// before anything else, so an answer is up to date after some three seconds even when nobody was here for a night; the
// hours before are read once the answer is on its way, from the newest back, until the past day is whole.
//
// The chain's archive node answers 50 blocks in 3 to 4 s (2 MB, measured): two such reads at a time, one server at once.
// From the same answers it is noted which wallets did something in which block (sources-deeds.ts, Dec 31, 2026), and once
// the day is whole the rest of the past ninety days is read for those notes alone.

/** The big trades of every subnet, in a field beside theirs. */
const BIG = "big";
/** Every move from one subnet to another (rotation.ts). */
const SHIFTS = "shifts";
/** How the clock's last round went, for its answer (growState). */
const WENT = "went";
const LOCK = "trades:lock";
/** The newest blocks may still be replaced by others. */
const SETTLE = 3;
/** Read before the answer goes out when the last read is older than this: the browser's own list starts 30 blocks back. */
const BEHIND = 20;
/** Blocks in some 18 minutes. */
const LATE = 90;
const PART = 100;
/** The older notes are read so many blocks at once, which is written down once: that takes some twenty seconds, or this long at most. */
const OLD = 400;
const OLD_MS = 45_000;
/** For long the node gives some 18 old blocks a second: a part no sooner than this after the last. */
const PACE_MS = 5_500;
/** The clock has time: what the node refuses (it has a budget of questions, and the other readings take from it too) is asked for again after each of these. */
const RESTS_MS = [5_000, 10_000, 20_000, 30_000] as const;
/** Somebody is waiting: once more, at once. */
const ONCE = [0] as const;
/** In a long reading the chain's newest block is asked for this often. */
const AGAIN_MS = 90_000;
/** So long an answer to somebody waits for what the notes need. */
const LIST_MS = 2_000;
const KEEP_S = 3 * 86_400;
const BLOCK_MS = 12_000;

type State = { read: Range[]; /** When the newest block read was, ms. */ at: number };
const parse = <T>(text: unknown): T | null => (typeof text === "string" ? (JSON.parse(text) as T) : null);
const behind = (s: State | null): number => (s ? (Date.now() - s.at) / BLOCK_MS : Infinity);
/** Whether the past day is there without a hole. */
const whole = (s: State): boolean => s.read[0][1] - s.read[0][0] >= DAY_BLOCKS - PART;

type Codes = Awaited<ReturnType<typeof codesNow>>;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
/** Every block of a part, with its trades; each one's events are shown to `also` on the way. `rests`: the moments, ms, before what the node would not give is asked for again. */
async function blocksOf(rpc: Rpc, [from, to]: Range, codes: Codes, also: Notes["see"], until: number, rests: readonly number[], timed: (block: number) => boolean) {
  const blocks = Array.from({ length: to - from + 1 }, (_, i) => to - i);
  const ask = (ns: readonly number[]) => [ns.slice(0, 50), ns.slice(50)].map((part) => (part.length ? readOld(rpc, part, codes, also, timed).then((bs) => bs.map((b) => [b.block, b] as const)) : []));
  const got = await askTill(ask, blocks, rests, async (ms) => {
    if (Date.now() + ms > until - 6_000) return false;
    await pause(ms);
    return true;
  });
  // one the node would not give is let go: the hours before it wait behind it
  const lost = blocks.filter((n) => !got.has(n));
  if (lost.length > 3) throw new Error(`trades: the node refused ${lost.length} blocks`);
  if (lost.length) console.warn(`[hub] trades: no events of ${lost.length} blocks`);
  return got;
}

async function readPart(rpc: Rpc, [from, to]: Range, was: State | null, codes: Codes, notes: Notes | null, until: number, rests: readonly number[]): Promise<State> {
  const seen: [block: number, ts: number | null, lock: Locked][] = [];
  const got = await blocksOf(rpc, [from, to], codes, (events, block, ts) => {
    notes?.see(events, block, ts);
    for (const lock of locksIn(events, codes)) seen.push([block, ts, lock]);
  }, until, rests, () => true);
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
  const locks = await pricedLocks(seen);
  const [had] = (ns.length || locks.length ? await storeRun([["HMGET", BOOK, ...ns, BIG, SHIFTS, LOCKS]]) : [[]]) as [unknown[]];
  const fields = ns.flatMap((n, i) => [n, JSON.stringify(mergeBook(parse<Slim[]>(had[i]) ?? [], by.get(n)!))]);
  if (big.length) fields.push(BIG, JSON.stringify(mergeBig(parse<Big[]>(had[ns.length]) ?? [], big)));
  if (shifts.length) fields.push(SHIFTS, JSON.stringify(mergeShifts(parse<Shift[]>(had[ns.length + 1]) ?? [], shifts, newest - DAY_BLOCKS)));
  if (locks.length) fields.push(LOCKS, JSON.stringify(mergeLocks(parse<NewLock[]>(had[ns.length + 2]) ?? [], locks, Date.now())));
  await storeRun([["HSET", BOOK, "state", JSON.stringify(state), ...fields], ["EXPIRE", BOOK, KEEP_S]]);
  await notes?.save(from, to).catch((e) => console.warn(`[hub] deeds: ${(e as Error)?.message}`));
  return state;
}

/** The locks of a part that are worth writing down, at the price of whale watch's last reading: the blocks are no older than a day, and nearly always minutes. */
async function pricedLocks(seen: readonly [block: number, ts: number | null, lock: Locked][]): Promise<NewLock[]> {
  if (!seen.length) return [];
  const { price } = await whalesNow();
  return seen
    .map(([block, ts, { w, n, tokens }]): NewLock => [block, Math.round((ts ?? Date.now()) / 1_000), n, addressFrom(Buffer.from(w, "hex").toString("latin1")), Math.round(tokens), Math.round(tokens * (price[n] ?? 0))])
    .filter((x) => x[5] >= LOCK_TAO);
}

/** Reads the blocks nobody read yet, the newest first, until `until` or for so many parts. One server at a time; the others go without. */
async function grow(until: number, parts = Infinity, went: { parts: number; old: number; why: string } = { parts: 0, old: 0, why: "" }): Promise<void> {
  // held for as long as this can take: two at once each lose what the other wrote
  const [mine] = await storeRun([["SET", LOCK, 1, "NX", "EX", Math.max(60, Math.ceil((until - Date.now()) / 1_000) + 10)]]);
  if (mine !== "OK") return;
  try {
    const rpc = createRpc({ urls: [BT_ARCHIVE], gapMs: 0, deadline: until });
    const [codes, [header], [was]] = await Promise.all([codesNow(), rpc.batch([["chain_getHeader", []]]) as Promise<[{ number: string }]>, storeRun([["HGET", BOOK, "state"]])]);
    let head = parseInt(header.number, 16) - SETTLE;
    let asked = Date.now();
    let state = parse<State>(was);
    // the trades never wait for the notes, nor go without them for the lack of a list. Nor does whoever is looking at them:
    // the list of who holds what can take half a minute, and the clock's next run writes down what this one leaves out
    const taking = clerk(codes).catch((e) => (console.warn(`[hub] deeds: ${(went.why = (e as Error)?.message)}`), null));
    const notes: Clerk | null = await (parts === Infinity ? taking : within(LIST_MS, taking, null));
    for (let i = 0; i < parts; i++) {
      // a part takes some four seconds
      if (until - Date.now() < 8_000) return;
      const hole = nextHole(state?.read ?? [], head, DAY_BLOCKS, PART);
      if (hole) {
        state = await readPart(rpc, hole, state, codes, notes?.notes() ?? null, until, parts === Infinity ? RESTS_MS : ONCE);
        went.parts++;
      } else {
        const older = parts === Infinity && until - Date.now() > OLD_MS ? notes?.hole(head, OLD) : null;
        if (!older) return;
        const mine = notes!.notes();
        // what was read is written down, also when the node gives no more of it: the next round goes on from there
        let least = older[1] + 1;
        for (let to = older[1]; to >= older[0]; to = least - 1) {
          const next = Date.now() + PACE_MS;
          const from = Math.max(older[0], to - PART + 1);
          const why = await blocksOf(rpc, [from, to], codes, mine.see, until, RESTS_MS, (b) => b % TIME_EVERY === 0).then(() => null, (e: unknown) => e as Error);
          if (why) {
            went.why = why.message;
            break;
          }
          least = from;
          await pause(next - Date.now());
        }
        if (least > older[1]) return;
        await mine.save(least, older[1]);
        went.old++;
      }
      // a long reading keeps up with the chain: somebody may be looking at the newest trades
      if (Date.now() - asked > AGAIN_MS) {
        const [now] = (await rpc.batch([["chain_getHeader", []]])) as [{ number: string }];
        head = parseInt(now.number, 16) - SETTLE;
        asked = Date.now();
      }
    }
  } finally {
    await storeRun([["DEL", LOCK]]).catch(() => null);
  }
}

const answers = async (n: number): Promise<[State | null, Slim[]]> => {
  const [[state, list]] = (await storeRun([["HMGET", BOOK, "state", n]])) as [[unknown, unknown]];
  return [parse<State>(state), parse<Slim[]>(list) ?? []];
};

/** One subnet's trades, the newest blocks read first when the last read is some minutes old; or (`known`) as they stand, at once. */
export async function bookOf(n: number, known = false): Promise<Book> {
  if (!storeOpen) throw new Error("trades: no store");
  let [state, list] = await answers(n);
  if (behind(state) > BEHIND && !(known && state)) {
    await grow(Date.now() + 14_000, 1).catch((e) => console.warn(`[hub] trades: ${(e as Error)?.message}`));
    [state, list] = await answers(n);
  }
  if (!state) throw new Error("trades: nothing read yet");
  const [from, block] = state.read[0];
  return { block, at: state.at, from, more: !whole(state), late: behind(state) > BEHIND, trades: list.filter((t) => t[0] >= from) };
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
  if (!storeOpen) return;
  const went = { parts: 0, old: 0, why: "" };
  await grow(until, Infinity, went).catch((e) => console.warn(`[hub] trades: ${(went.why = (e as Error)?.message)}`));
  if (went.parts || went.old || went.why) await storeRun([["HSET", BOOK, WENT, `${went.parts} ${went.old} ${went.why}`.trim().slice(0, 120)]]).catch(() => null);
}

/** How many blocks of the past day's trades are there, and how the clock's last round went: parts of the day, rounds of the older notes, and what stopped it. */
export async function growState(): Promise<[number, string] | null> {
  if (!storeOpen) return null;
  const [[state, went]] = (await storeRun([["HMGET", BOOK, "state", WENT]])) as [[unknown, unknown]];
  const [from, to] = parse<State>(state)?.read[0] ?? [1, 0];
  return [to - from + 1, typeof went === "string" ? went : ""];
}

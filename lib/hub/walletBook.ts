// What a member's wallets did (Dec 29, 2026; Jesus: "i don't think the port is updating correctly with p/l it should also
// have recent trades w/ something to indicate entries and something to indicate sells on the chart"). Pure.
//
// The chain keeps no list of a wallet's trades. It does keep, at every block there ever was, how often the wallet had
// signed something and how much TAO it had: two blocks where both are the same have no trade between them, and where they
// differ the time between is cut up until the very block is known. What the wallet did in it is in that block's own list
// of events: which tokens, how many and for how much TAO. The newest come first, and each is known the moment it is found:
// everything after `since` is whole, and `since` moves back as the reading goes on (Jesus, the same day: "reading your
// wallets past looks stuck", "recent trades doesnt show anything").
//
// Read by the member's own browser (portfolio/_components/past.ts); the address and all of this stay there.
import type { Holding } from "./bags.ts";
import type { ActLine } from "./tape.ts";

/** The account at a block: how often it had signed, and its TAO that is not staked. */
export type Look = readonly [b: number, x: number, f: number];
/** Everything it held at a block. `s`: the TAO each subnet's trade was for (more than 0: bought), out of that block's events. */
export type Full = { b: number; t: number; x: number; f: number; h: readonly Holding[]; s?: readonly Holding[] };
/** What a block's events say the wallet did in it (tape.ts actOf). `t`: when that was, where the notes say (deeds.ts). */
export type Act = { b: number; t?: number; m: readonly ActLine[] };
export type Kept = { looks: readonly Look[]; fulls: readonly Full[]; acts: readonly Act[] };
export const NO_BOOK: Kept = { looks: [], fulls: [], acts: [] };

/** The most trades (and other things signed) that are looked for, the newest first: one that trades all day long is not read to its beginning. */
export const MOST_DEEDS = 400;
/** Less TAO than this coming in is dust somebody sent. */
const DUST = 0.001;
const changed = (a: Look, b: Look): boolean => a[1] !== b[1] || Math.abs(a[2] - b[2]) > DUST;

/** What is worked out of a book is worked out once: every reading makes a new one. */
function once<T>(f: (k: Kept) => T): (k: Kept) => T {
  const had = new WeakMap<Kept, { v: T }>();
  return (k) => {
    const got = had.get(k) ?? { v: f(k) };
    had.set(k, got);
    return got.v;
  };
}

/** Every block the account is known at, oldest first. */
export const lineOf = once((k: Kept): readonly Look[] => {
  const by = new Map<number, Look>(k.looks.map((l) => [l[0], l]));
  for (const r of k.fulls) by.set(r.b, [r.b, r.x, r.f]);
  return [...by.values()].sort((a, b) => a[0] - b[0]);
});

/** The last block at or before `from` the account is known at; -1: none. */
const startOf = (line: readonly Look[], from: number): number => line.findLastIndex((l) => l[0] <= from);

/** Whether the account at a block is known: from a reading of it, or from two around it that say the same. */
export function knownAt(line: readonly Look[], b: number): boolean {
  const i = startOf(line, b);
  return i >= 0 && (line[i][0] === b || (i + 1 < line.length && !changed(line[i], line[i + 1])));
}

// ---------- what to ask for next

/** Questions in one POST, and once there are many places to look at. */
const PER = 8;
const MANY = 24;
/** So many of the newest are closed in on at once. The node answers no more a second however many are asked, so a wallet with hundreds of changes shows its trades from the newest back, not all of them at the end. */
const WIDE = 40;
/** Where only a few changes are left to be found, each is closed in on by sixteenths: 4,096 blocks are three trips. */
const FEW_OPEN = 3;
const SIXTEENTHS = 15;
/** Where questions are scarce (`short`) the middle alone is asked about from here on: each answer halves a stretch. */
const SCARCE = 12;
/** The newest trades are found one by one, as fast as can be; the others many at a time. */
const FIRST = 5;
/** A stretch nobody looked at yet is looked at this many blocks apart (some 14 hours), four rounds of eighths from a very block; a long one at no more than so many places. */
const GRID = 4_096;
const PLACES = 80;
const NOBODY: ReadonlySet<number> = new Set();

// What our server's notes say of a wallet (deeds.ts, Dec 31, 2026): each deed's block, how often the wallet paid in it, what
// its TAO did, and the tokens that moved.
type Noted = ReadonlyMap<number, { f: number; x: number; m: readonly ActLine[]; t?: number }>;
/** A deed's TAO is right to this, for the network's fee, and the sum of them to a millionth of all that moved. */
const FEE = 0.002;
/** The notes count no further. */
const PAID = 3;
/**
 * Both sides of every noted deed, without asking for them: between two known blocks the notes must lead from what the
 * account was to what it became, in how often it signed and in its TAO. Where they don't, something is not in them (an
 * exchange's wallet, a block nobody could read), and that stretch is looked into as ever, until they do.
 */
export function toldLooks(line: readonly Look[], from: number, noted: Noted): Look[] {
  if (line.length < 2 || !noted.size) return [];
  const all = [...noted].filter(([b]) => b > from).sort((a, b) => a[0] - b[0]);
  const out: Look[] = [];
  let j = 0;
  for (let i = Math.max(0, startOf(line, from)); i < line.length - 1; i++) {
    const [a, c] = [line[i], line[i + 1]];
    while (j < all.length && all[j][0] <= a[0]) j++;
    const first = j;
    while (j < all.length && all[j][0] <= c[0]) j++;
    const mine = all.slice(first, j);
    if (!mine.length || c[0] - a[0] === 1) continue;
    let more = c[1] - a[1] - mine.reduce((s, [, d]) => s + d.x, 0);
    const often = mine.filter(([, d]) => d.x === PAID);
    if (more < 0 || (more > 0 && often.length !== 1)) continue;
    const left = c[2] - a[2] - mine.reduce((s, [, d]) => s + d.f, 0);
    if (Math.abs(left) > FEE * (mine.length + 1) + 1e-6 * mine.reduce((s, [, d]) => s + Math.abs(d.f), 0)) continue;
    let [x, f] = [a[1], a[2]];
    mine.forEach(([b, d], n) => {
      if (b - 1 > a[0] && mine[n - 1]?.[0] !== b - 1) out.push([b - 1, x, f]);
      x += d.x;
      if (d.x === PAID) {
        x += more;
        more = 0;
      }
      f += d.f + left / mine.length;
      if (b < c[0]) out.push([b, x, f]);
    });
  }
  return out;
}
/**
 * The days (of `per` blocks) in which something happened that is not known to its block, the newest first: their notes are
 * of use. A stretch longer than a day says nothing about which: daysIn looks at its days first. (Dec 31, 2026: every day of
 * three months was asked for, some 200 KB each, for a wallet that traded on five of them.)
 */
export function openDays(line: readonly Look[], from: number, per: number): number[] {
  const first = Math.max(0, startOf(line, from));
  const out = new Set<number>();
  let deeds = 0;
  for (let i = line.length - 2; i >= first && deeds < MOST_DEEDS; i--) {
    if (!changed(line[i], line[i + 1])) continue;
    deeds++;
    const [a, b] = [Math.max(from, line[i][0]), line[i + 1][0]];
    if (b - line[i][0] > 1 && b - line[i][0] <= per) for (let d = Math.floor(b / per); d >= Math.floor((a + 1) / per); d--) out.add(d);
  }
  return [...out].sort((a, b) => b - a);
}
/**
 * Blocks to look at next, for one POST; none: everything since `from` is known to its block, or MOST_DEEDS are, or what
 * is left is being asked already (`busy`). `lead`: the newest change alone, closed in on as fast as can be, so that there
 * is something to show at once. The others take the ones after it, several at a time once there are many: a question about
 * each of eight says more than eight about one. `waits`: a stretch the notes may still say something of.
 * `isNamed`: a block whose name is known, so that it can be asked about right away.
 * `short`: there is little left to ask with, so what each question tells counts for more than how many trips it takes.
 */
export function nextLooks(line: readonly Look[], from: number, lead = true, busy: ReadonlySet<number> = NOBODY, waits: (a: number, b: number) => boolean = () => false, isNamed: (b: number) => boolean = () => true, short = false): number[] {
  if (!line.length) return [];
  const first = startOf(line, from);
  if (first < 0) return gridOf(line, from).filter((b) => !busy.has(b)).slice(-MANY);
  const asked = [...busy];
  const open: number[] = [];
  let deeds = 0;
  /** Those not known to their block, the ones that are being asked about with them. */
  let left = 0;
  /** Those at the newest end that are known to their block. */
  let done = 0;
  for (let i = line.length - 2; i >= first && deeds < MOST_DEEDS && left < WIDE; i--) {
    if (!changed(line[i], line[i + 1])) continue;
    deeds++;
    const [a, b] = [line[i][0], line[i + 1][0]];
    if (b - a === 1) done += deeds === done + 1 ? 1 : 0;
    else {
      left++;
      if (!asked.some((x) => x > a && x < b) && !waits(a, b)) open.push(i);
    }
  }
  if (lead && done >= FIRST) lead = false;
  // all of them places aheadOf() names: another trip is half a second, another place in it next to nothing (past.ts sends many as several requests at once)
  const each = short ? (left <= FEW_OPEN ? PER - 1 : left < SCARCE ? 3 : 1) : left <= FEW_OPEN ? SIXTEENTHS : lead || left < MANY ? PER - 1 : left < 60 ? 3 : 1;
  const out: number[] = [];
  for (const i of open) {
    const [a, b] = [line[i][0], line[i + 1][0]];
    const way = (n: number) => (b - a > GRID * PER && left < 60 ? wide(a, b).filter((x) => !busy.has(x)) : cut(a, b, n));
    // fewer places whose names are known are sooner told than more that have to be named first
    const next = each > PER - 1 && !way(each).every(isNamed) && way(PER - 1).every(isNamed) ? way(PER - 1) : way(each);
    if (out.length && out.length + next.length > (lead ? PER : MANY)) break;
    out.push(...next);
    if (lead && out.length > PER / 2) break;
  }
  return out;
}
/** The last blocks of the days (of `per` blocks) from `a` on and before `b`: from one to the next is one day's notes. */
const endsOf = (a: number, b: number, per: number): number[] => steps(a, b + 1, per).map((x) => x - 1);
/** Where a stretch began, and the way there cut up already: since `noted` a day at a time (of `per` blocks), as the notes are. */
export const gridOf = (line: readonly Look[], from: number, noted = Infinity, per = GRID): number[] => {
  const known = new Set(line.map((l) => l[0]));
  const to = line[line.length - 1][0];
  const since = Math.min(to, Math.max(from, noted));
  return [from, ...wide(from, since), ...(since < to ? [since > from ? since - 1 : from, ...endsOf(since, to, per)] : [])].filter((b, i, all) => !known.has(b) && all.indexOf(b) === i);
};
/** So many days are looked at one by one; of more, the weeks first. */
const FEW_DAYS = 24;
/** The same for the stretches of more than a day in which something happened, as far back as there are notes: a look at the end of each day (or week) says in which. */
export function daysIn(line: readonly Look[], from: number, noted: number, per: number): number[] {
  return line.flatMap(([b], i) => {
    const a = Math.max(from, noted, line[i - 1]?.[0] ?? b);
    if (b - a <= per || !changed(line[i - 1], line[i])) return [];
    const days = endsOf(a, b, per);
    return (days.length <= FEW_DAYS ? days : endsOf(a, b, per * 7)).filter((x) => x > a);
  });
}
/** Whether there is a stretch longer than a day, since the notes began, in which something happened or may have: which days it was on is worth a list. */
export const longIn = (line: readonly Look[], from: number, noted: number, per: number): boolean =>
  line[0][0] <= from ? daysIn(line, from, noted, per).length > 0 : line[line.length - 1][0] - Math.max(from, noted) > per;
/** What is known of the days (deeds.ts packList): those that are told whole, those the wallet did something on, those whose notes were asked for, and how many deeds the notes had so far. */
type Days = { whole: ReadonlySet<number>; did: ReadonlySet<number>; asked: ReadonlySet<number>; deeds: ReadonlyMap<number, unknown>; /** Of days no list knows, so many of the newest are asked for all the same. */ recent: number; /** Some of them, or a list, are on their way. */ pending: boolean; listing: boolean };
/**
 * The days (of `per` blocks, from `first` to `today`) whose notes are of use, the newest first, and the blocks the account
 * has to be looked at all the same: where the range begins, and at the ends of days nobody noted. The end of every day is
 * looked at only once all notes are in and don't lead from one known block to the next (toldLooks).
 */
export function daysToRead(line: readonly Look[], from: number, first: number, today: number, per: number, { whole, did, asked, deeds, recent, pending, listing }: Days): { notes: number[]; looks: number[] } {
  const began = line[0][0] <= from;
  const looks = began ? daysIn(line, from, first * per, per) : gridOf(line, from, first * per, per);
  const dayOf = (b: number) => Math.floor(b / per);
  if (listing) return { notes: [], looks: began ? [] : looks.filter((b) => b <= from) };
  const near = (d: number) => !whole.has(d) && d > today - recent;
  const open = line.flatMap(([b], i): [number, number][] => {
    if (!i) return b > from ? [[from, b]] : [];
    const a = line[i - 1][0];
    return b > from && b - a > 1 && changed(line[i - 1], line[i]) ? [[Math.max(from, a), b]] : [];
  });
  const days = [...openDays(line, from, per), ...[...did, ...Array.from({ length: recent }, (_, i) => today - i).filter(near)].filter((d) => open.some(([a, b]) => d >= dayOf(a + 1) && d <= dayOf(b)))];
  // one that trades all day long is not read to its beginning
  const notes = deeds.size >= MOST_DEEDS ? [] : [...new Set(days)].filter((d) => d >= first && (did.has(d) || !whole.has(d)) && !asked.has(d)).sort((a, b) => b - a);
  const told = (d: number) => whole.has(d) || near(d);
  const hoped = !began || notes.length > 0 || pending;
  return { notes, looks: looks.filter((b) => b <= from || !hoped || !told(dayOf(b)) || !told(dayOf(b) + 1)) };
}
/** The places a long stretch is looked at first. */
export function wide(a: number, b: number): number[] {
  let step = GRID;
  while (stepsIn(a, b, step) > PLACES) step *= 2;
  return steps(a, b, step);
}
/** The multiples of `step` between two blocks: how many, and which. */
const stepsIn = (a: number, b: number, step: number): number => Math.max(0, Math.ceil(b / step) - Math.floor(a / step) - 1);
const steps = (a: number, b: number, step: number): number[] => Array.from({ length: stepsIn(a, b, step) }, (_, i) => (Math.floor(a / step) + 1 + i) * step);
/** Up to `n` blocks between two others, no closer together than is of use (`near`): always multiples of 1, 2, 4, 8 and so on, so that whoever asks lands on the same ones and what is known of them is of use again. */
function cut(a: number, b: number, n: number, near = 1): number[] {
  if (b - a < 2) return [];
  let step = 1;
  while (stepsIn(a, b, step) > n || (step * 2 <= near && stepsIn(a, b, step * 2) > 0)) step *= 2;
  return steps(a, b, step);
}

/** Every block nextLooks can ask for once these are answered, so that their names come along with the answer: half the trips. */
export function aheadOf(line: readonly Look[], blocks: readonly number[]): number[] {
  const all = [...new Set([...line.map((l) => l[0]), ...blocks])].sort((a, b) => a - b);
  const mine = new Set(blocks);
  const each = blocks.length > SIXTEENTHS ? PER - 1 : SIXTEENTHS;
  return all.slice(1).flatMap((b, i) => (mine.has(b) || mine.has(all[i]) ? cut(all[i], b, each) : []));
}

/** The blocks at which something happened, the newest first, and the block since which all of them are known. */
export function deedBlocks(line: readonly Look[], from: number): { at: number[]; since: number } {
  const first = startOf(line, from);
  const at: number[] = [];
  for (let i = line.length - 2; i >= Math.max(0, first); i--) {
    if (!changed(line[i], line[i + 1])) continue;
    if (line[i + 1][0] - line[i][0] > 1 || at.length >= MOST_DEEDS) return { at, since: line[i + 1][0] };
    at.push(line[i + 1][0]);
  }
  return { at, since: line[Math.max(0, first)]?.[0] ?? Infinity };
}

/** The blocks known to have something in them whose events were not read yet, the newest first, behind a gap or not. */
export function nextActs(k: Kept, from: number): number[] {
  const line = lineOf(k);
  const first = Math.max(0, startOf(line, from));
  const have = new Set(k.acts.map((a) => a.b));
  const out: number[] = [];
  let deeds = 0;
  for (let i = line.length - 2; i >= first && deeds < MOST_DEEDS; i--) {
    if (!changed(line[i], line[i + 1])) continue;
    deeds++;
    if (line[i + 1][0] - line[i][0] === 1 && !have.has(line[i + 1][0])) out.push(line[i + 1][0]);
  }
  // and where something went though the account shows nothing: somebody who may trade for it did (a proxy)
  for (let i = k.fulls.length - 1; i > 0; i--) {
    const [a, c] = [k.fulls[i - 1], k.fulls[i]];
    if (c.b - a.b === 1 && a.b >= line[first][0] && !have.has(c.b) && !out.includes(c.b) && leftOf(a, c, []).some((l) => Math.abs(l.by) > l.may)) out.push(c.b);
  }
  return out.sort((a, b) => b - a);
}

/** The newest block since which everything is known and read. */
export const readSince = once((k: Kept): number => {
  const { at, since } = deedBlocks(lineOf(k), 0);
  const have = new Set(k.acts.map((a) => a.b));
  return at.find((b) => !have.has(b)) ?? since;
});

/** The stretches in which something is still to be found or read, the newest first: their first and last block. */
const openOf = once((k: Kept): readonly (readonly [number, number])[] => {
  const line = lineOf(k);
  const have = new Set(k.acts.map((a) => a.b));
  return line.slice(1).flatMap((l, i) => (changed(line[i], l) && (l[0] - line[i][0] > 1 || !have.has(l[0])) ? [[line[i][0], l[0]] as const] : [])).reverse();
});

/** Tokens this much more than what was bought, for every day they were held, are rewards: on no subnet is it more than 0.52% a day (all 132 of them measured, Dec 30, 2026). */
const GROWS = 0.006;
const DAY_BLOCKS = 7_200;
/** More than rewards, and none of the wallet's own doing: tokens somebody sent, or a subnet that went. As a share of the wallet. */
const SENT = 0.03;
/** As a share of one token: when this much more than its rewards came, it is looked for, as its price may have doubled since; less is said of the later reading. */
const SOMEOF = 0.06;
/** Of what is held of a token: more than its rewards by this much, and it came from elsewhere. */
const FEW = 0.01;
/** Less than before is never a reward: somebody who may trade for the wallet did, without its own signature. One trade in ten is of that kind (measured, Dec 29, 2026). */
const GONE = 0.005;
/** So much at once is looked for to its very block, as what it was worth depends on the hour. A token that came by itself so often already is a miner's or an owner's payout, as those come every day: the day is enough. */
const BIG = 0.1;
const OFTEN = 2;
/** At so many moments of the screen's range all it held is read, before its trades are found: the line can be drawn, and what the trades don't explain shows. */
const ROUGH = 7;
/** Further back, this far apart; and no more of them than this, for a wallet that something comes to every day. */
const APART = 45 * DAY_BLOCKS;
const MOST_FULLS = 240;
const MOST_ROUGH = 400;
/** So many stretches at a time are closed in on. */
const GAPS = 4;
const worthOf = (h: readonly Holding[], px: (n: number) => number): number => h.reduce((s, [n, x]) => s + x * px(n), 0);

/** Unless fewer trades than this are left to be found. */
const SOME = 4;
/** The first moments anything but the account is asked about: the start, and a few after it. */
export const roughOf = (from: number, to: number): number[] => [from, ...cut(from, to, ROUGH)];

/**
 * What the chain counted as a token's shares at some blocks (myWallet.ts shareKeys), null where it can't be asked: only a
 * trade or a transfer changes them. The same at two moments, and nothing came between them; and as the count is one small
 * question where all that is held takes the node a second, what came by itself is found by it.
 */
export type Prints = ((n: number) => ReadonlyMap<number, string> | null) & { /** Whether the validators of all that was held at a block are among those that are counted. A reading of an earlier visit says no more than the tokens. */ all?: (b: number) => boolean; /** How many counts were asked for so far. */ asked?: number };
const NO_PRINTS: Prints = () => null;
const NONE: ReadonlyMap<number, readonly number[]> = new Map();
/** A token that was traded more often than this between two readings is not followed so. */
const OWN = 12;
/** Each token that came is closed in on by itself, in some eighty questions. When it's more of them than this, a few readings of everything say it of all at once. */
const EACH = 6;
/** Nor when so many counts were asked for already: the node takes some 38 questions a second. */
const COUNTED = 500;
/** The newest block between two readings at which a token's shares changed by no trade; or where to look for it; "same": there is none. Null: they can't tell. */
function cameAt(a: number, c: number, n: number, acts: readonly Act[], prints: Prints, sure: boolean): { block: number } | { look: number[] } | "same" | null {
  const had = prints(n);
  if (!had) return null;
  const own = new Set(acts.filter((x) => x.b > a && x.b <= c && x.m.some((l) => l[0] === n)).map((x) => x.b));
  if (own.size > OWN) return null;
  const missing = [...new Set([a, c, ...[...own].flatMap((b) => [b - 1, b])])].filter((b) => !had.has(b));
  // where something came for certain, the first question asks where as well
  if (missing.length) return { look: [...missing, ...(sure && !own.size ? cut(a, c, ROUGH) : [])].filter((b) => !had.has(b)) };
  const at = [...had.keys()].filter((b) => b >= a && b <= c).sort((x, y) => x - y);
  // in more than so many places, by nobody's trade: a payout every so often, and each of them is not followed to its block
  if (at.filter((q, i) => i > 0 && had.get(at[i - 1]) !== had.get(q) && ![...own].some((b) => b > at[i - 1] && b <= q)).length > OFTEN) return null;
  for (let i = at.length - 1; i > 0; i--) {
    const [p, q] = [at[i - 1], at[i]];
    if (had.get(p) === had.get(q) || (q - p === 1 && own.has(q))) continue;
    return q - p === 1 ? { block: q } : { look: cut(p, q, SIXTEENTHS) };
  }
  return "same";
}
/** Where a change is looked for next, whichever of the places that are being asked about it turns out to lie between: their names can come along. `had`: those that are known. */
export function besideOf(had: Iterable<number>, asked: ReadonlySet<number>): number[] {
  const at = [...new Set([...had, ...asked])].sort((x, y) => x - y);
  return at.flatMap((q, i) => (i && (asked.has(q) || asked.has(at[i - 1])) ? cut(at[i - 1], q, SIXTEENTHS) : []));
}

/**
 * The blocks everything held is needed at: at the start and, for the screen's own range (`rough`), at a few moments after
 * it; and once all trades are known, where the wallet came to hold something else than they say, until its block is found.
 */
export const nextFulls = (k: Kept, from: number, px: (n: number) => number, rough = false): number[] => nextHeld(k, from, px, rough).fulls;
/** The same, and the blocks the shares of some tokens are needed at (`prints`: which ones, by block). */
export function nextHeld(k: Kept, from: number, px: (n: number) => number, rough = false, known: Prints = NO_PRINTS): { fulls: number[]; prints: ReadonlyMap<number, readonly number[]> } {
  const newest = k.fulls[k.fulls.length - 1];
  if (!newest) return { fulls: [], prints: NONE };
  // a moment that was read before, on another visit, does as well
  const near = (b: number, by: number) => k.fulls.some((r) => Math.abs(r.b - b) <= by);
  const since = readSince(k);
  // once every trade is known the line follows from them, and a few that are missing are found sooner than all of these are read
  const slow = rough && since > from && openOf(k).filter((x) => x[1] > from).length >= SOME;
  const want = [...(k.fulls[0].b <= from ? [] : [from]), ...(slow ? cut(from, newest.b, ROUGH).filter((b) => !near(b, (newest.b - from) / (ROUGH * 3))) : [])];
  if (want.length) return { fulls: want.sort((a, b) => a - b), prints: NONE };
  const most = worthOf(newest.h, px);
  // one step of the chart is near enough, and further back a day
  const fine = (b: number) => (rough ? Math.min(DAY_BLOCKS, Math.max(256, (newest.b - from) / 42)) : nearAt(newest.b - b));
  const did = new Set(k.acts.map((x) => x.b));
  // what the trades don't explain is known once those between the two readings are: those before and after may be open still
  const unread = openOf(k);
  const open: { a: number; b: number; to: number }[] = [];
  const pairs = new Set<number>();
  const prints = new Map<number, Set<number>>();
  /** How often each token came by itself, of those times that are known to their block. */
  const times = new Map<number, number>();
  for (const x of k.acts) for (const [n, by, tao] of x.m) if (by > 0 && tao === 0) times.set(n, (times.get(n) ?? 0) + 1);
  /** And how often it let go of more than it can have had, by its trades alone: of a payout every so often, each time. */
  const paid = new Map<number, number>();
  for (const s of shortAt(k.fulls[0], newest.b, k.acts)) paid.set(s.n, (paid.get(s.n) ?? 0) + 1);
  for (let i = k.fulls.length - 2; i >= 0 && k.fulls.length < (rough ? MOST_ROUGH : MOST_FULLS) && open.length < GAPS; i--) {
    const [a, c] = [k.fulls[i], k.fulls[i + 1]];
    if (c.b <= from) break;
    if (c.b - a.b <= 1 || unread.some(([x, y]) => x < c.b && y > a.b)) continue;
    const part = Math.max(worthOf(a.h, px), worthOf(c.h, px), most / 3);
    const left = leftOf(a, c, k.acts);
    const odd = (way: 1 | -1, of = left) => of.reduce((s, l) => s + Math.max(0, l.by * way - l.may) * px(l.n), 0);
    const gone = odd(-1) > GONE * part;
    // one for the other is a trade, to be found to its block. A sale shows in the wallet's TAO by itself, and what was only sent away needs no more than the hour
    const swap = gone && odd(1) > odd(-1) / 2;
    // over a long time much of what came would pass for rewards, where there was anything to earn them
    const long = !rough && c.b - a.b > (APART * 4) / 3 && [a, c].some((r) => r.h.some(([n, x]) => n !== 0 && x > 0));
    const few = Math.max(LEAST_FLOW, part / 500);
    // a good part of one of its tokens, and more than crumbs, is looked for as well, or that one's entry would never be known
    // and so is what would be said of the later reading, when it's worth a hundredth of the wallet: what it cost depends on the day
    const late = (l: { n: number; by: number; may: number; most: number }) => l.by > l.may + FEW * l.most && l.by * px(l.n) > part / 100 && (times.get(l.n) ?? 0) < OFTEN;
    const more = odd(1) > SENT * part || left.some((l) => (l.by > l.may + SOMEOF * l.most && l.by * px(l.n) > few) || late(l));
    // what came and was gone again between the two shows right before it went
    const short = paid.size ? shortAt(a, c.b, k.acts).filter((s) => s.by * px(s.n) > few && (paid.get(s.n) ?? 0) <= OFTEN && !near(s.b - 1, 0)) : [];
    for (const s of short) pairs.add(s.b - 1);
    if (short.length || (!gone && !more && !long)) continue;
    const fresh = left.filter((l) => l.by > l.may && (times.get(l.n) ?? 0) < OFTEN);
    const big = odd(1, fresh) > BIG * part;
    // the ones being closed in on count too: not all of them at once
    if (big) for (const l of fresh) times.set(l.n, (times.get(l.n) ?? 0) + 1);
    // a block in which it signed something that was no trade comes first
    // (where nothing is missing there is nothing to find in them: somebody who sends TAO every day has hundreds)
    const maybe = gone || more ? k.acts.filter((x) => x.b > a.b && x.b <= c.b && !x.m.some((l) => l[2] > 0) && !near(x.b, 0)).slice(-8) : [];
    if (maybe.length) for (const x of maybe) pairs.add(x.b).add(x.b - 1);
    if (maybe.length) continue;
    // what came by itself, by the shares of it: to the very block
    const by = gone ? [] : [...new Set([...fresh.map((l) => l.n), ...(long ? c.h.filter(([n, x]) => x * px(n) > few && (times.get(n) ?? 0) < OFTEN).map((x) => x[0]) : [])])].filter((n) => n !== 0);
    // "same", and yet there is more of it: rewards, unless it came to a validator nobody knows of here, and then only a reading of everything shows it
    const said = by.map((n) => cameAt(a.b, c.b, n, k.acts, known, more)).map((x, j) => (x === "same" && !known.all?.(c.b) && fresh.some((l) => l.n === by[j]) ? null : x));
    const met = said.filter((x, j) => x !== null && x !== "same" && [a.b, c.b].every((b) => known(by[j])?.has(b))).length;
    if (met > EACH || (met && (known.asked ?? 0) > COUNTED)) said.fill(null);
    said.forEach((x, j) => {
      if (x === null || x === "same") return;
      if ("block" in x) pairs.add(x.block).add(x.block - 1);
      else for (const b of x.look) prints.set(b, (prints.get(b) ?? new Set()).add(by[j]));
    });
    if (said.some((x) => x !== null && x !== "same")) continue;
    const settled = !gone && by.length > 0 && !said.includes(null);
    if (settled) continue;
    if (long && !gone && !more) open.push({ a: a.b, b: c.b, to: APART });
    else if (swap || big || did.has(c.b)) open.push({ a: a.b, b: c.b, to: 1 });
    else if (c.b - a.b > fine(a.b)) open.push({ a: a.b, b: c.b, to: fine(a.b) });
  }
  // three places in each: the node takes such readings one after the other, up to a second each where nobody asked before, so more of them cost more than another round
  return { fulls: (pairs.size ? [...pairs].sort((a, b) => b - a) : open.flatMap((o) => cut(o.a, o.b, 3, o.to))).filter((b) => !near(b, 0)), prints: new Map([...prints].map(([b, ns]) => [b, [...ns]])) };
}
/**
 * The blocks in which it let go of more tokens than its trades since `a` can have left it with, all rewards counted: some
 * came by themselves before that. Two readings far apart don't show it, when all of them were gone again by the second.
 */
function shortAt(a: Full, to: number, acts: readonly Act[]): { n: number; b: number; by: number }[] {
  const has = new Map(a.h.map(([n, x]) => [n, { x, b: a.b }]));
  const short: { n: number; b: number; by: number }[] = [];
  for (const act of acts) {
    if (act.b <= a.b || act.b > to) continue;
    for (const [n, by] of act.m) {
      if (n === 0) continue;
      const was = has.get(n) ?? { x: 0, b: a.b };
      const x = was.x * (1 + (GROWS * (act.b - was.b)) / DAY_BLOCKS) + by;
      if (x < SENT * by) short.push({ n, b: act.b, by: -x });
      has.set(n, { x: Math.max(0, x), b: act.b });
    }
  }
  return short;
}
/** What changed between two readings that the wallet's trades don't explain, in tokens, and how much of that may be rewards. */
function leftOf(a: Full, c: Full, acts: readonly Act[]): { n: number; by: number; may: number; most: number }[] {
  const mine = acts.filter((x) => x.b > a.b && x.b <= c.b);
  const did = mine.flatMap((x) => x.m);
  const [was, is] = [new Map(a.h), new Map(c.h)];
  // the account's own TAO is known at every block: only what is staked can hide something
  was.set(0, taoOf(a.h) - a.f);
  is.set(0, taoOf(c.h) - c.f);
  const days = (c.b - a.b) / DAY_BLOCKS;
  return [...new Set([...was.keys(), ...is.keys(), ...did.map((l) => l[0])])].map((n) => {
    let x = was.get(n) ?? 0;
    let most = x;
    for (const l of did) if (l[0] === n) most = Math.max(most, (x += l[1]));
    const by = (is.get(n) ?? 0) - x;
    most = Math.max(most, is.get(n) ?? 0);
    // only what was held earns, and only while it was: ten tokens bought a day before the later reading did not earn for three months
    let [y, at, earned] = [was.get(n) ?? 0, a.b, 0];
    const grow = (b: number) => {
      const more = Math.max(0, y) * (atMost(b - at) - 1);
      [y, at, earned] = [y + more, b, earned + more];
    };
    for (const x of mine)
      for (const l of x.m)
        if (l[0] === n) {
          grow(x.b);
          y += l[1];
        }
    grow(c.b);
    return { n, by, may: most * 0.004 + (by > 0 ? Math.min(earned, most * GROWS * days) : 0), most };
  });
}
/** The most that rewards make of one token in so many blocks: they earn too. */
const atMost = (blocks: number): number => (1 + GROWS) ** (blocks / DAY_BLOCKS);
/** How close two readings are for what came between them to be known well enough: a day, and further back a thirtieth of the time since. */
const nearAt = (ago: number): number => Math.max(DAY_BLOCKS, ago / 30);
/**
 * Tokens that came or went between two readings, by nobody's trade: it is said of the later one. `now`: the newest block.
 * Only of readings that are close enough; a few tokens of the many that were there are not looked for any closer (a payout
 * every day makes much of them in a month), so those are said of any two: up to SOMEOF them, where the looking begins.
 */
const cameOf = (a: Full, c: Full, acts: readonly Act[], now: number): Map<number, number> => {
  if (acts.some((x) => x.b === c.b)) return new Map();
  const near = c.b - a.b <= nearAt(now - a.b);
  return new Map(leftOf(a, c, acts).filter((l) => Math.abs(l.by) > l.may + FEW * l.most && (near || (l.by > 0 && l.by <= l.may + SOMEOF * l.most))).map((l) => [l.n, l.by]));
};
/** What is known of a moment between two others at which nothing had changed: only what was staked is left to ask. */
export function standing(k: Kept, b: number): { t: number; x: number; f: number } | null {
  const line = lineOf(k);
  const i = startOf(line, b);
  const [p, q] = [line[i], line[i + 1]];
  if (!p || !q || (p[0] !== b && changed(p, q))) return null;
  const j = k.fulls.findIndex((r) => r.b >= b);
  const [a, c] = [k.fulls[j - 1], k.fulls[j]];
  return a && c ? { t: Math.round(a.t + ((c.t - a.t) * (b - a.b)) / (c.b - a.b)), x: p[1], f: p[2] } : null;
}

/** With what was just read; what lies between two blocks that say the same is let go. */
export function withRead(k: Kept, looks: readonly Look[], fulls: readonly Full[] = [], acts: readonly Act[] = []): Kept {
  const at = new Map([...k.fulls, ...fulls].map((r) => [r.b, r]));
  const all = lineOf({ looks: [...k.looks, ...looks], fulls: [...at.values()], acts: [] });
  const did = new Map([...k.acts, ...acts].map((a) => [a.b, a]));
  /** The one before it that stays. */
  let last = all[0];
  return {
    looks: all.filter((l, i) => {
      const after = all[i + 1];
      // the two around it must say the same too: TAO that goes in steps too small to count is a slope, and without the steps it would look like a trade that is never found
      const stays = i === 0 || !after || at.has(l[0]) || did.has(l[0]) || did.has(l[0] + 1) || changed(last, l) || changed(l, after) || changed(last, after);
      if (stays) last = l;
      return stays && !at.has(l[0]);
    }),
    fulls: [...at.values()].sort((a, b) => a.b - b.b),
    acts: [...did.values()].sort((a, b) => a.b - b.b),
  };
}

/** Whether the newest of it still says what the wallet has now. */
export function upToDate(k: Kept, now: { x: number; f?: number; h: readonly Holding[] }, px: (n: number) => number): boolean {
  const last = k.fulls[k.fulls.length - 1];
  if (last === undefined || last.x !== now.x || Math.abs(last.f - (now.f ?? last.f)) > DUST) return false;
  const [was, is] = [new Map(last.h), new Map(now.h)];
  const most = Math.max(worthOf(last.h, px), worthOf(now.h, px));
  return [...new Set([...was.keys(), ...is.keys()])].reduce((s, n) => s + Math.abs((is.get(n) ?? 0) - (was.get(n) ?? 0)) * px(n), 0) <= SENT * most;
}

/** Whether the search goes back past `from` for certain, so that what is before it need not wait for what comes after: the wallet did next to nothing since, or it had a good part of something then that it still has. */
export function goesOn(k: Kept, from: number, px: (n: number) => number): boolean {
  const newest = k.fulls[k.fulls.length - 1];
  const line = lineOf(k);
  const at = line[startOf(line, from)];
  if (newest && at && at[1] > 0 && newest.x - at[1] < RECENT) return true;
  const then = k.fulls.findLast((r) => r.b <= from);
  if (!newest || !then || then === newest) return false;
  const least = Math.max(LEAST_FLOW, worthOf(newest.h, px) / 500);
  const was = new Map(then.h);
  return newest.h.some(([n, x]) => n !== 0 && Math.min(x, was.get(n) ?? 0) * px(n) >= least);
}

const LEAST = 0.0005;
const LEAST_FLOW = 0.01;
/** So many trades the list wants, when there are as many. */
const RECENT = 10;
/** Whether there are trades to show, and the entry of everything the wallet still holds, or sold since `from`, is known, but for crumbs: going further back finds nothing more to say. */
export function wholeStory(k: Kept, px: (n: number) => number, from = Infinity): boolean {
  const newest = k.fulls[k.fulls.length - 1];
  if (!newest || deedBlocks(lineOf(k), 0).at.length >= MOST_DEEDS) return true;
  const story = storyOf([k], px);
  // it signed something before, and that may be the trades somebody looks for
  if (story.deeds.length < RECENT && lineOf(k)[0][1] > 0) return false;
  const { lots, blind } = lotsOf(story, beganWith([k]), (n, b) => tokensAt(k, n, b - 1), () => 1, (n) => px(n));
  const least = Math.max(LEAST_FLOW, worthOf(newest.h, px) / 500);
  return newest.h.every(([n, x]) => n === 0 || x * px(n) < least || lots.has(n)) && !blind.some((d) => d.b > from && d.tao >= least);
}
/** How much of what is needed since `from` is done, 0 to 1, for a bar that fills. How often the wallet signed says how many there are to find. */
export function doneOf(k: Kept, from: number): number {
  const line = lineOf(k);
  const first = startOf(line, from);
  if (first < 0) return 0;
  const all = line.slice(first);
  const have = new Set(k.acts.map((a) => a.b));
  const whole = Math.log2(Math.max(4, all[all.length - 1][0] - all[0][0]));
  const gaps = all.slice(1).flatMap((l, i) => (changed(all[i], l) ? [l[0] - all[i][0] > 1 ? 0.9 * Math.max(0, 1 - Math.log2(l[0] - all[i][0]) / whole) : have.has(l[0]) ? 1 : 0.9] : [])).slice(-MOST_DEEDS);
  const most = Math.max(gaps.length, Math.min(MOST_DEEDS, all[all.length - 1][1] - all[0][1]));
  return most ? gaps.reduce((s, x) => s + x, 0) / most : 1;
}

const KEEP_ROUGH = 7_200;
/** What is worth keeping in the browser: the two sides of whatever came or went, and else one moment a day. */
export function thin(k: Kept): Kept {
  const { fulls } = k;
  const deed = (i: number, j: number) => fulls[i] && fulls[j] && (fulls[j].b - fulls[i].b === 1 || cameOf(fulls[i], fulls[j], k.acts, fulls[fulls.length - 1].b).size > 0);
  let last = -Infinity;
  const keep = fulls.filter((r, i) => {
    const is = i === 0 || i === fulls.length - 1 || deed(i - 1, i) || deed(i, i + 1) || r.b - last > KEEP_ROUGH * 0.9;
    if (is) last = r.b;
    return is;
  });
  return { looks: k.looks, fulls: keep, acts: k.acts };
}

// ---------- what those blocks say

const taoOf = (h: readonly Holding[]): number => h.find((x) => x[0] === 0)?.[1] ?? 0;
/**
 * The book with both sides of every deed in it, as if all it held had been read there: what it did is known from the
 * events, and what the readings before and after leave open are rewards, which grew with what was held. Only what is known
 * without a hole: before `readSince` there are the readings alone.
 */
export const pointsOf = once((k: Kept): readonly Full[] => {
  const since = readSince(k);
  const line = new Map(lineOf(k).map((l) => [l[0], l]));
  const have = new Set(k.fulls.map((r) => r.b));
  const said = (m: readonly ActLine[], tao: number): Holding[] => {
    const trades = m.filter((l) => l[2] > 0);
    const paid = trades.reduce((s, l) => s + (l[1] > 0 ? -l[2] : l[2]), 0);
    // what really left the wallet, the network's fee with it, where nothing else happened in the block
    const one = trades.every((l) => l[1] > 0) || trades.every((l) => l[1] < 0);
    const by = one && paid && Math.abs(tao / paid - 1) < 0.03 ? tao / paid : 1;
    const sum = new Map<number, number>();
    for (const l of trades) sum.set(l[0], (sum.get(l[0]) ?? 0) + (l[1] > 0 ? l[2] : -l[2]) * by);
    return [...sum];
  };
  const out: Full[] = [];
  k.fulls.forEach((c, i) => {
    const a = k.fulls[i - 1] as Full | undefined;
    const did = k.acts.filter((x) => x.b > (a?.b ?? -1) && x.b <= c.b && x.b > since && line.has(x.b - 1) && line.has(x.b));
    const both = (b: number) => have.has(b) && have.has(b - 1);
    const mine = did.filter((x) => !both(x.b));
    const last = did.find((x) => x.b === c.b);
    // a hole before them: what was held right after it follows from what came after, and a little too much of that is rewards
    const hole = !(a && a.b >= since);
    const came = hole || c.b - a.b <= 1 ? new Map<number, number>() : cameOf(a, c, k.acts, k.fulls[k.fulls.length - 1].b);
    if (!mine.length && !came.size && !(hole && since < c.b)) return void out.push(last ? { ...c, s: said(last.m, taoOf(c.h) - taoOf(a?.h ?? [])) } : c);
    // the notes say when; else it is somewhere on the way
    const when = new Map(mine.flatMap((x) => (x.t ? [[x.b, x.t], [x.b - 1, x.t - 12_000]] : [])) as [number, number][]);
    const timeAt = (b: number) => when.get(b) ?? (a ? a.t + ((c.t - a.t) * (b - a.b)) / (c.b - a.b) : c.t - (c.b - b) * 12_000);
    const ns = new Set([...c.h, ...(a?.h ?? []), ...mine.flatMap((x) => x.m)].map((x) => x[0]));
    const end = new Map(c.h).set(0, rootOf(c));
    const sums = new Map<number, number>();
    for (const x of mine) for (const [n, by] of x.m) sums.set(n, (sums.get(n) ?? 0) + by);
    const from = hole ? since : a.b;
    const begin = new Map([...ns].map((n): [number, number] => {
      if (!hole) return [n, n === 0 ? rootOf(a) : (new Map(a.h).get(n) ?? 0)];
      const left = (end.get(n) ?? 0) - (sums.get(n) ?? 0);
      const most = Math.max(end.get(n) ?? 0, ...mine.map((x) => Math.abs(x.m.find((l) => l[0] === n)?.[1] ?? 0)));
      if (left >= most * (0.01 + (GROWS * (c.b - from)) / DAY_BLOCKS)) return [n, left];
      // but what it sold before it had bought as many, it had: no reward makes tokens out of none
      let [x, at, bare, need, must] = [0, from, 0, 0, false];
      for (const y of mine) {
        const by = y.m.reduce((s, l) => (l[0] === n ? s + l[1] : s), 0);
        if (!by) continue;
        x = x * atMost(y.b - at) + by;
        at = y.b;
        need = Math.max(need, -(bare += by));
        if (x < -FEW * most && x < 0.1 * by) must = true;
        x = Math.max(0, x);
      }
      return [n, must ? Math.min(left, need) : 0];
    }));
    // tokens that came by themselves were there before a trade that could not have been without them; else they are said of the end
    const early = new Map<number, [n: number, by: number][]>();
    for (const [n, by] of came) {
      let x = begin.get(n) ?? 0;
      let j = by > 0 ? mine.findIndex((y) => (x += y.m.filter((l) => l[0] === n).reduce((s, l) => s + l[1], 0)) < -0.01 * by) : -1;
      while (j >= 0 && mine[j].b - (j ? mine[j - 1].b : from) < 2) j--;
      if (j >= 0) early.set(j, [...(early.get(j) ?? []), [n, by]]);
    }
    const late = [...came].filter(([n]) => ![...early.values()].some((e) => e.some((y) => y[0] === n)));
    const byIn = (j: number, n: number) => mine[j].m.reduce((s, l) => (l[0] === n ? s + l[1] : s), 0);
    const cameIn = (j: number, n: number) => early.get(j)?.find((l) => l[0] === n)?.[1] ?? 0;
    /** Whether the deed `j` can have left nothing: what follows needs no more than was bought or came since, with its rewards. */
    const emptied = (n: number, j: number): boolean => {
      let x = 0;
      let at = mine[j].b;
      const grow = (b: number) => {
        x *= atMost(b - at);
        at = b;
      };
      for (let i = j + 1; i < mine.length; i++) {
        const by = byIn(i, n);
        const more = cameIn(i, n);
        if (!by && !more) continue;
        grow(mine[i].b);
        x += more + by;
        if (x < -FEW * Math.abs(by)) return false;
        x = Math.max(0, x);
      }
      grow(c.b);
      return (end.get(n) ?? 0) - (late.find((l) => l[0] === n)?.[1] ?? 0) <= x * (1 + FEW) + 1e-6;
    };
    const path = new Map([...ns].map((n): [number, number[]] => {
      // what the deeds alone would have left after each, and how much was held for how long between them
      let x = begin.get(n) ?? 0;
      let b = from;
      let area = 0;
      let grew = 0;
      // where it sold all it had, what it had earned by then is what it sold on top of the deeds before: no part of that is of what it holds now
      const known = [{ area: 0, grew: 0 }];
      const areas = mine.map((y, j) => {
        area += x * (y.b - b);
        b = y.b;
        const had = x + cameIn(j, n);
        const by = byIn(j, n);
        x = Math.max(0, had + by);
        if (by < 0 && had + by <= had * 1e-6 && -by <= had * (1.004 + (GROWS * (y.b - from)) / DAY_BLOCKS) && emptied(n, j)) known.push({ area, grew: (grew -= had + by) });
        return area;
      });
      area += x * (c.b - b);
      known.push({ area, grew: (end.get(n) ?? 0) - (begin.get(n) ?? 0) - (sums.get(n) ?? 0) - (came.get(n) ?? 0) });
      return [n, areas.map((y) => {
        const i = Math.max(0, known.findLastIndex((q) => q.area <= y));
        const [p, q] = [known[i], known[Math.min(i + 1, known.length - 1)]];
        return q.area > p.area ? p.grew + ((q.grew - p.grew) * (y - p.area)) / (q.area - p.area) : p.grew;
      })];
    }));
    const now = new Map(begin);
    /** `gone`: what goes in the next block: it was there. */
    const point = (b: number, grown: number, gone: readonly ActLine[] = [], as = b): Full => {
      const [, x, f] = line.get(as)!;
      const h = [...ns].map((n): Holding => [n, Math.max(0, (now.get(n) ?? 0) + (path.get(n)![grown] ?? 0), -gone.filter((l) => l[0] === n).reduce((s, l) => s + l[1], 0)) + (n === 0 ? f : 0)]).filter((y) => y[1] > 1e-6);
      return { b, t: Math.round(timeAt(b)), x, f, h: h.sort((p, q) => (p[0] === 0 ? -1 : q[0] === 0 ? 1 : q[1] - p[1])) };
    };
    if (hole && line.has(since) && !have.has(since) && !(mine.length && mine[0].b - 1 <= since)) {
      const [, x, f] = line.get(since)!;
      out.push({ b: since, t: Math.round(timeAt(since)), x, f, h: [...begin].map(([n, y]): Holding => [n, y + (n === 0 ? f : 0)]).filter((y) => y[1] > 1e-6) });
    }
    mine.forEach((x, j) => {
      if (early.has(j)) {
        if (out[out.length - 1]?.b !== x.b - 2) out.push(point(x.b - 2, j, [], x.b - 1));
        for (const [n, by] of early.get(j)!) now.set(n, (now.get(n) ?? 0) + by);
      }
      const was = point(x.b - 1, j, x.m);
      for (const [n, by] of x.m) now.set(n, (now.get(n) ?? 0) + by);
      const is = x.b === c.b ? c : point(x.b, j);
      if (!have.has(x.b - 1) && out[out.length - 1]?.b !== x.b - 1) out.push(was);
      if (x.b !== c.b) out.push({ ...is, s: said(x.m, taoOf(is.h) - taoOf(was.h)) });
    });
    if (late.length && out[out.length - 1]?.b !== c.b - 1) {
      const h = new Map(c.h);
      for (const [n, by] of late) h.set(n, (h.get(n) ?? 0) - by);
      out.push({ ...c, b: c.b - 1, t: c.t - 12_000, h: [...h].filter((y) => y[1] > 1e-6) });
    }
    out.push(last ? { ...c, s: said(last.m, taoOf(c.h) - taoOf(out[out.length - 1]?.h ?? [])) } : c);
  });
  return out.sort((x, y) => x.b - y.b);
});

/** What the wallet held at a block, as far as the book knows: at the last moment before it that is known, with the rewards since; else at the first. */
export function heldAt(k: Kept, b: number): Map<number, number> {
  const all = pointsOf(k);
  const i = all.findLastIndex((r) => r.b <= b);
  const [p, q] = [all[Math.max(0, i)], all[i + 1]];
  if (!p || !q || p.b >= b) return new Map(p?.h ?? []);
  const next = new Map(q.h);
  return new Map(p.h.map(([n, x]) => [n, x + ((next.get(n) ?? x) - x) * ((b - p.b) / (q.b - p.b))]));
}

/** The same of one subnet's tokens. A book of a big wallet has 140 subnets in every moment of it, and this is asked for each trade. */
export function tokensAt(k: Kept, n: number, b: number): number {
  const all = pointsOf(k);
  const i = all.findLastIndex((r) => r.b <= b);
  const [p, q] = [all[Math.max(0, i)], all[i + 1]];
  const x = p?.h.find((y) => y[0] === n)?.[1];
  if (x === undefined) return 0;
  return !q || p.b >= b ? x : x + ((q.h.find((y) => y[0] === n)?.[1] ?? x) - x) * ((b - p.b) / (q.b - p.b));
}

/** A subnet's tokens bought or sold: how many, and the TAO that was paid or came back, fees with it. */
export type Deed = { b: number; t: number; n: number; buy: boolean; tokens: number; tao: number };
/** What came in (more than 0) or went out without a trade; `n` 0: TAO. */
export type Flow = { b: number; t: number; n: number; tokens: number };
export type Story = { deeds: Deed[]; flows: Flow[]; /** Everything all of them did since then is known, ms; of some of them it can be more. */ since: number; sinceBlock: number };

/** The TAO staked on Root, and what it grew by from one block to the next apart from what was staked or taken back: rewards that were claimed. */
/** What of its TAO is staked. Never less than none: what is held is kept to nine digits and what lies free to the last one, so the difference can fall a speck below. */
const rootOf = (r: Full): number => Math.max(0, taoOf(r.h) - r.f);
const rootBy = (a: Full, c: Full, act: Act): number => rootOf(c) - rootOf(a) - act.m.reduce((s, l) => s + (l[0] === 0 ? l[1] : 0), 0);

/** Next to a trade, a change this small is a reward that came in the same block. */
const BESIDE = 0.02;

/** The subnets whose tokens a deed changed. */
function changes(a: readonly Holding[], b: readonly Holding[], px: (n: number) => number): { n: number; by: number; worth: number }[] {
  const was = new Map(a);
  const is = new Map(b);
  const all = [...new Set([...was.keys(), ...is.keys()])].filter((n) => n !== 0).map((n) => {
    const by = (is.get(n) ?? 0) - (was.get(n) ?? 0);
    return { n, by, worth: Math.abs(by) * px(n) };
  });
  const most = Math.max(Math.abs(taoOf(b) - taoOf(a)), ...all.map((x) => x.worth));
  return all.filter((x) => Math.abs(x.by) > 1e-6 && x.worth >= Math.max(LEAST, most * BESIDE));
}

function deedOf(b: number, t: number, was: readonly Holding[], is: readonly Holding[], said: ReadonlyMap<number, number>, got: number, px: (n: number) => number): { deeds: Deed[]; flows: Flow[] } {
  const tao = taoOf(is) - taoOf(was);
  const all = changes(was, is, px);
  const deeds: Deed[] = [];
  const flows: Flow[] = [];
  const put = (n: number, by: number, paid: number) => deeds.push({ b, t, n, buy: by > 0, tokens: Math.abs(by), tao: paid });
  // the block's own events say what each was for
  const told = all.filter((x) => (said.get(x.n) ?? 0) * x.by > 0);
  for (const x of told) put(x.n, x.by, Math.abs(said.get(x.n)!));
  let left = tao + told.reduce((s, x) => s + said.get(x.n)!, 0);
  const rest = all.filter((x) => !told.includes(x));
  const worth = rest.reduce((s, x) => s + x.worth, 0);
  // tokens that went for TAO without a trade: a subnet that was closed pays out what it had. The rest was sent
  if (rest.length && rest.every((x) => x.by < 0) && left > Math.max(LEAST, worth * 0.2)) {
    for (const x of rest) put(x.n, x.by, (left * x.worth) / (worth || 1));
    left = 0;
  } else for (const x of rest) flows.push({ b, t, n: x.n, tokens: x.by });
  // claimed from Root's rewards: earned, not put in
  if (left > 0) left = Math.max(0, left - got);
  const traded = deeds.reduce((s, d) => s + d.tao, 0);
  if (Math.abs(left) > Math.max(LEAST_FLOW, traded * BESIDE)) flows.push({ b, t, n: 0, tokens: left });
  return { deeds, flows };
}

/** What each of the wallets held where its own known time begins: of that the entry is not known. */
export function beganWith(books: readonly Kept[]): Map<number, number> {
  const all = new Map<number, number>();
  for (const k of books) for (const [n, x] of heldAt(k, readSince(k))) all.set(n, (all.get(n) ?? 0) + x);
  return all;
}

/** Everything the wallets did, each since all of it is known, the newest first: what one of them sent another is nothing at all. `px`: each token's price in TAO, about. */
export function storyOf(books: readonly Kept[], px: (n: number) => number): Story {
  const by = new Map<number, { t: number; was: Map<number, number>; is: Map<number, number>; said: Map<number, number>; got: number }>();
  let since = 0;
  let sinceT = 0;
  const add = (m: Map<number, number>, l: readonly Holding[]) => l.forEach(([n, x]) => m.set(n, (m.get(n) ?? 0) + x));
  for (const k of books) {
    const known = readSince(k);
    const all = pointsOf(k);
    const acts = new Map(k.acts.map((x) => [x.b, x]));
    if (known > since) {
      since = known;
      sinceT = all.find((r) => r.b >= known)?.t ?? Infinity;
    }
    all.forEach((r, i) => {
      const a = all[i - 1];
      if (!a || r.b - a.b !== 1 || r.b <= known) return;
      const e = by.get(r.b) ?? { t: r.t, was: new Map(), is: new Map(), said: new Map(), got: 0 };
      add(e.was, a.h);
      add(e.is, r.h);
      if (r.s) add(e.said, r.s);
      if (acts.has(r.b)) e.got += Math.max(0, rootBy(a, r, acts.get(r.b)!));
      by.set(r.b, e);
    });
  }
  const all = [...by].sort((a, b) => b[0] - a[0]).map(([b, e]) => deedOf(b, e.t, [...e.was], [...e.is], e.said, e.got, px));
  return { deeds: all.flatMap((x) => x.deeds), flows: all.flatMap((x) => x.flows), since: sinceT, sinceBlock: since };
}

// ---------- profit and loss

/**
 * What staking added (Jesus, Dec 30, 2026: "a tracker next to your holdings that tracks how much extra you've earned from
 * staking rewards"): `grown` tokens since the wallets last had none of it, up to right after their last trade, when there
 * were `x`. NaN: something else came or went that nobody can explain, and it would be a wrong number.
 */
export type Grown = { b: number; t: number; x: number; grown: number };
/** What came by itself since: rewards, when it is no more than they can be, and no less than nothing. */
const addedTo = (s: Grown, x: number, t: number): number => {
  const by = x - s.x;
  return by > s.x * (FEW + (GROWS * Math.max(0, t - s.t)) / 86_400_000) || by < -FEW * s.x ? NaN : by;
};
/** All of it up to `t`, when `x` tokens are held; null: not known. */
export function earnedOf(s: Grown | undefined, x: number, t: number): number | null {
  const all = s ? s.grown + addedTo(s, x, t) : NaN;
  return Number.isFinite(all) ? Math.max(0, all) : null;
}
/** TAO on Root earns too, but it waits at the validator until it is claimed: what was claimed so far, since the wallets last had nothing there. Null: they had before what is known begins, or something else came. */
export function claimedOf(books: readonly Kept[]): number | null {
  let sum = 0;
  for (const k of books) {
    const since = readSince(k);
    const all = pointsOf(k).filter((r) => r.b >= since);
    if (!all.length || rootOf(all[0]) > LEAST_FLOW) return null;
    const acts = new Map(k.acts.map((x) => [x.b, x]));
    let mine = 0;
    for (let i = 1; i < all.length; i++) {
      const [a, c] = [all[i - 1], all[i]];
      const act = c.b - a.b === 1 ? acts.get(c.b) : undefined;
      const by = act ? rootBy(a, c, act) : addedTo({ b: a.b, t: a.t, x: rootOf(a), grown: 0 }, rootOf(c), c.t);
      if (Number.isNaN(by) && Math.abs(rootOf(c) - rootOf(a)) > LEAST_FLOW) mine = NaN;
      else mine += by || 0;
      if (rootOf(c) < LEAST_FLOW) mine = 0;
    }
    sum += mine;
  }
  return Number.isFinite(sum) ? Math.max(0, sum) : null;
}

/** What was paid for the tokens of a subnet still held: `paid` of them, for so much TAO, worth so many dollars then. */
export type Lot = { paid: number; tao: number; usd: number };
/** The most tokens those can have become with their rewards, and when that was. More than that, and part of them has no known entry. */
type Cover = { most: number; t: number };
/** The part of what is held that may have come unseen while the entry is still said. */
const PART = 0.2;
/** A sale's profit: what came back less what those tokens had cost. */
export type Closed = { b: number; t: number; n: number; tao: number; usd: number; /** Over what they cost. */ byTao: number | null; byUsd: number | null; /** When the first of them was bought, and what each had cost (pnl.ts). */ from: number; inTao: number; inUsd: number };
/** What became of one buy: its cost (less that of what was sent away since), what its own tokens were sold for, and which part of what is held of that subnet now is still of it. */
export type Fate = { b: number; n: number; tao: number; usd: number; backTao: number; backUsd: number; left: number };
/**
 * The entries, at the average cost: a sale takes its share of the cost with it, rewards cost nothing, and tokens that
 * came from elsewhere cost what they were worth when they came. A subnet held since before `story.since` has no known
 * entry until all of it was sold, and neither has one of which more is there than was bought and earned: no profit is
 * said of either, for it would be a wrong one. `held`: tokens held right before a block. `rate`: TAO in dollars. `px`: a token in TAO.
 */
export function lotsOf(story: Story, start: ReadonlyMap<number, number>, held: (n: number, b: number) => number, rate: (t: number) => number | null, px: (n: number, t: number) => number | null): { lots: Map<number, Lot>; closed: Closed[]; /** Sales of what has no known entry. */ blind: Deed[]; buys: Fate[]; /** What staking added to each, for earnedOf(). */ grown: Map<number, Grown>; /** When the first buy of what is still held was. */ since: Map<number, number> } {
  const lots = new Map<number, Lot>();
  const buys: Fate[] = [];
  /** The buys of which something is still held, by subnet: how many of its tokens at this step, which part of all it bought, and what those cost. */
  const going = new Map<number, { f: Fate; x: number; part: number; tao: number; usd: number }[]>();
  /** What was held of a subnet right after its last step. */
  const stood = new Map<number, { b: number; t: number; x: number }>();
  const grown = new Map<number, Grown>();
  const since = new Map<number, number>();
  /** `x` of them are held right before a step: a buy's tokens grew with their rewards, and no more than rewards do. */
  const grow = (n: number, b: number, t: number, x: number): number => {
    const s = stood.get(n);
    if (s?.b === b) return s.x;
    const by = !s || s.x <= 0 || none.has(n) ? 1 : Math.min(Math.max(1, x / s.x), 1 + (GROWS * Math.max(0, t - s.t)) / 86_400_000);
    if (by > 1) for (const k of going.get(n) ?? []) k.x *= by;
    return x;
  };
  const none = new Set([...start].filter(([n, x]) => n !== 0 && x * (px(n, story.since) ?? 1) > LEAST_FLOW).map(([n]) => n));
  const closed: Closed[] = [];
  const blind: Deed[] = [];
  const cover = new Map<number, Cover>();
  const most = (n: number, t: number) => {
    const c = cover.get(n);
    return c ? c.most * (1 + (GROWS * Math.max(0, t - c.t)) / 86_400_000) : 0;
  };
  /** So many tokens are there: a few more than are known to have come cost what they are worth then, as any that were sent; and where it is a good part of them, the entry is not known. */
  const meet = (n: number, t: number, x: number) => {
    const extra = x - most(n, t);
    const p = px(n, t);
    const usd = rate(t);
    if (none.has(n) || !(extra >= x * 0.02) || extra * (p ?? 1) < LEAST_FLOW) return;
    if (extra > x * PART || p === null || usd === null) return void none.add(n);
    const lot = lots.get(n) ?? { paid: 0, tao: 0, usd: 0 };
    lots.set(n, { paid: lot.paid + extra, tao: lot.tao + extra * p, usd: lot.usd + extra * p * usd });
    cover.set(n, { most: x, t });
  };
  const steps = [...story.deeds.map((d) => ({ ...d, deed: d as Deed | null, by: d.buy ? d.tokens : -d.tokens, cost: d.tao as number | null })), ...story.flows.filter((f) => f.n !== 0).map((f) => ({ ...f, deed: null as Deed | null, by: f.tokens, cost: null as number | null }))].sort((a, b) => a.b - b.b || a.by - b.by);
  for (const s of steps) {
    const usd = rate(s.t);
    const before = Math.max(held(s.n, s.b), -s.by);
    if (s.by < 0) meet(s.n, s.t, before);
    const lot = lots.get(s.n) ?? { paid: 0, tao: 0, usd: 0 };
    const cost = s.cost ?? Math.abs(s.by) * (px(s.n, s.t) ?? NaN);
    const there = grow(s.n, s.b, s.t, s.by < 0 ? before : held(s.n, s.b));
    stood.set(s.n, { b: s.b, t: s.t, x: Math.max(0, there + s.by) });
    const g = grown.get(s.n);
    grown.set(s.n, { b: s.b, t: s.t, x: Math.max(0, there + s.by), grown: g ? g.grown + (g.b === s.b ? 0 : addedTo(g, there, s.t)) : 0 });
    if (s.by > 0) {
      if (!since.has(s.n)) since.set(s.n, s.t);
      cover.set(s.n, { most: most(s.n, s.t) + s.by, t: s.t });
      if (Number.isNaN(cost) || usd === null) none.add(s.n);
      else lots.set(s.n, { paid: lot.paid + s.by, tao: lot.tao + cost, usd: lot.usd + cost * usd });
      if (s.deed && usd !== null) {
        const f: Fate = { b: s.b, n: s.n, tao: cost, usd: cost * usd, backTao: 0, backUsd: 0, left: 0 };
        buys.push(f);
        going.set(s.n, [...(going.get(s.n) ?? []), { f, x: s.by, part: 1, tao: cost, usd: cost * usd }]);
      }
      continue;
    }
    const part = before > 0 ? Math.min(1, -s.by / before) : 1;
    const gone = part > 0.998;
    for (const k of going.get(s.n) ?? []) {
      if (s.deed) {
        k.f.backTao += (cost * k.x) / before;
        k.f.backUsd += usd === null ? NaN : (cost * usd * k.x) / before;
      } else {
        k.f.tao -= k.tao * k.part * (gone ? 1 : part);
        k.f.usd -= k.usd * k.part * (gone ? 1 : part);
      }
      k.x *= 1 - part;
      k.part *= 1 - part;
    }
    if (gone) going.delete(s.n);
    cover.set(s.n, { most: gone ? 0 : most(s.n, s.t) * (1 - part), t: s.t });
    if (s.deed) {
      if (none.has(s.n) || usd === null) blind.push(s.deed);
      else closed.push({ b: s.b, t: s.t, n: s.n, tao: cost - lot.tao * part, usd: cost * usd - lot.usd * part, byTao: lot.tao > 0 ? cost / (lot.tao * part) - 1 : null, byUsd: lot.usd > 0 ? (cost * usd) / (lot.usd * part) - 1 : null, from: since.get(s.n) ?? s.t, inTao: lot.tao / lot.paid, inUsd: lot.usd / lot.paid });
    }
    if (gone) {
      grown.delete(s.n);
      since.delete(s.n);
      lots.delete(s.n);
      none.delete(s.n);
    } else lots.set(s.n, { paid: lot.paid * (1 - part), tao: lot.tao * (1 - part), usd: lot.usd * (1 - part) });
  }
  const end = steps[steps.length - 1];
  for (const n of [...lots.keys()]) meet(n, end.t, held(n, end.b + 1));
  for (const n of none) lots.delete(n);
  for (const [n, all] of going) {
    const is = grow(n, end.b + 1, end.t, held(n, end.b + 1));
    for (const k of all) k.f.left = is > 0 ? Math.min(1, k.x / is) : 0;
  }
  return { lots, closed: closed.reverse(), blind, buys, grown, since };
}

/**
 * What was put into each token between one moment of the chart and the next, in the chart's unit; null where not
 * everything is known. `rate`: what one TAO is in that unit.
 */
export function putsOf(story: Story, until: number, grid: readonly number[], rate: (t: number) => number | null, px: (n: number, t: number) => number | null): (Map<number, number> | null)[] {
  const out = grid.slice(1).map((t, i): Map<number, number> | null => (grid[i] >= story.since - 60_000 && t <= until ? new Map() : null));
  const put = (t: number, n: number, tao: number | null) => {
    const i = grid.findIndex((g) => g >= t) - 1;
    const m = out[i];
    if (!m) return;
    const r = rate(t);
    if (tao === null || r === null) out[i] = null;
    else m.set(n, (m.get(n) ?? 0) + tao * r);
  };
  for (const d of story.deeds) {
    put(d.t, d.n, d.buy ? d.tao : -d.tao);
    put(d.t, 0, d.buy ? -d.tao : d.tao);
  }
  for (const f of story.flows) {
    const p = f.n === 0 ? 1 : px(f.n, f.t);
    put(f.t, f.n, p === null ? null : f.tokens * p);
  }
  return out;
}

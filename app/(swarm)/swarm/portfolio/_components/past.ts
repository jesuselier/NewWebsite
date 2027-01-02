"use client";

import { useEffect, useId, useMemo, useRef, useSyncExternalStore } from "react";
import { holdingsOf, type Holding, type Reading } from "@/lib/hub/bags";
import { ARCHIVE_HTTP, KEY, rpcBody, uintLE } from "@/lib/hub/burnsLive";
import { DEED_DAY, DEED_DAYS, LIST_DAYS, NO_NOTES, deedKey, joinOwn, listedIn, ownOf, type Own } from "@/lib/hub/deeds";
import { SHARES_NEW, accountKey, bytesOf, freeTao, placesOf, shareKeys, sharesOf, signedOf, stakesOf, walletAsks } from "@/lib/hub/myWallet";
import { EVENTS_KEY, actOf, bytesOfHex, rawOfAddress, type TapeCodes } from "@/lib/hub/tape";
import { NO_BOOK, aheadOf, besideOf, daysToRead, doneOf, goesOn, knownAt, lineOf, longIn, nextActs, nextHeld, nextLooks, standing, thin, toldLooks, upToDate, wholeStory, withRead, type Act, type Full, type Kept, type Look, type Prints } from "@/lib/hub/walletBook";
import { dayList, dayNotes, notedSince } from "../../_member/deedNotes";
import { bookOfWhale, whaleBooks } from "../../_member/whaleBooks";
import { askLight, readAccounts, readOwed, readWallet } from "../../terminal/_components/wallet";
import { BOOK_KEY, NOW_KEY, myWallets } from "./store";

// What the member's wallets hold now, held before and traded (Dec 28 and 29, 2026), read by their own browser from
// Bittensor's public nodes: the addresses go nowhere else. The past never changes, so what was read once is kept in the
// browser, and a visit reads only what is new. Of anybody else's wallet (a whale's, whales/_components/WhalePort.tsx) nothing
// is kept: it is known until the page closes, and what is kept of the member's own stays as it is.
/** How often a wallet is asked whether anything happened (200 bytes), and every how many times all it holds is read again. */
const PEEK_MS = 20_000;
const ALL_EVERY = 6;
const BLOCK_MS = 12_000;

const isHoldings = (x: unknown): x is Holding[] => Array.isArray(x) && x.every((y) => Array.isArray(y) && y.length === 2 && y.every(Number.isFinite));
const isReading = (x: unknown): x is Reading => typeof x === "object" && x !== null && Number.isFinite((x as Reading).t) && Number.isFinite((x as Reading).x) && isHoldings((x as Reading).h);
const isFull = (x: unknown): x is Full => isReading(x) && Number.isFinite((x as Full).b) && Number.isFinite((x as Full).f) && ((x as Full).s === undefined || isHoldings((x as Full).s));
const isLook = (x: unknown): x is Look => Array.isArray(x) && x.length === 3 && x.every(Number.isFinite);
function kept<T>(key: string, ok: (x: unknown) => x is T): [string, T][] {
  try {
    return Object.entries(JSON.parse(localStorage.getItem(key) ?? "{}") as object).filter((e): e is [string, T] => ok(e[1]));
  } catch {
    return [];
  }
}
function keep(key: string, all: Readonly<Record<string, unknown>>): void {
  try {
    localStorage.setItem(key, JSON.stringify(all));
  } catch {
    // private mode, or no room left: read again next time
  }
}
const short = <T extends Reading>(r: T): T => ({ ...r, t: Math.round(r.t), h: r.h.map(([n, x]) => [n, Number(x.toPrecision(9))] as const) });

// ---------- now

type HeldNow = { now: ReadonlyMap<string, Reading>; failed: boolean };
const NOTHING: HeldNow = { now: new Map(), failed: false };
let held: HeldNow | null = null;
const hearing = new Set<() => void>();
const heldNow = (): HeldNow => (held ??= { now: new Map(kept(NOW_KEY, (x): x is Reading[] => Array.isArray(x) && x.length > 0 && isReading(x[0])).map(([w, l]) => [w, l[0]] as const)), failed: false });
const say = (next: Partial<HeldNow>) => {
  held = { ...heldNow(), ...next };
  for (const l of hearing) l();
};
const hear = (l: () => void) => {
  hearing.add(l);
  return () => void hearing.delete(l);
};
const asks = new Map<string, { by: number; stop: () => void }>();
/** Asks for these wallets for as long as somebody wants them: one asking for the page, however many tiles show them (Dec 29, 2026). */
function follow(key: string): () => void {
  if (!key) return () => {};
  let mine = asks.get(key);
  if (!mine) {
    const names = key.split(",").filter(Boolean);
    const seen = new Map<string, string>();
    const bad = new Set<string>();
    const mark = (a: { signed: number; free: number }) => `${a.signed} ${a.free}`;
    let turn = 0;
    const put = (w: string, r: Reading) => {
      const now = new Map(heldNow().now).set(w, r);
      const mine = myWallets();
      if (mine.includes(w)) keep(NOW_KEY, Object.fromEntries(mine.flatMap((x) => (now.has(x) ? [[x, [now.get(x)]]] : []))));
      say({ now, failed: bad.size > 0 });
      return mine.includes(w);
    };
    const read = (ws: readonly string[]) => {
      for (const w of ws)
        readWallet(w).then(
          (got) => {
            seen.set(w, mark(got));
            bad.delete(w);
            const mine = put(w, short({ t: Date.now(), x: got.signed, f: got.free, o: heldNow().now.get(w)?.o, h: holdingsOf(got.free, got.stakes) }));
            // what waits to be claimed is a question of its own: nothing waits for it
            if (mine) readOwed(w).then((o) => o !== heldNow().now.get(w)?.o && put(w, { ...heldNow().now.get(w)!, o }), () => undefined);
          },
          () => {
            bad.add(w);
            say({ failed: true });
          },
        );
    };
    const all = () => {
      turn = 0;
      if (document.visibilityState === "visible") read(names);
    };
    // a trade shows in what the wallet signed: all it holds is read again at once, not two minutes later; so is one that did not come
    const peek = () => {
      if (document.visibilityState !== "visible") return;
      if (++turn >= ALL_EVERY) return all();
      readAccounts(names).then((got) => read(names.filter((w, i) => got[i] && (bad.has(w) || (seen.has(w) && seen.get(w) !== mark(got[i]))))), () => undefined);
    };
    all();
    const t = setInterval(peek, PEEK_MS);
    document.addEventListener("visibilitychange", all);
    asks.set(key, (mine = { by: 0, stop: () => { clearInterval(t); document.removeEventListener("visibilitychange", all); } }));
  }
  mine.by++;
  return () => {
    if (--mine.by) return;
    mine.stop();
    asks.delete(key);
  };
}
/** Every wallet's holdings now, a few seconds after they change; the last ones known until then. */
export function useHeldNow(wallets: readonly string[]): HeldNow {
  const key = wallets.join();
  useEffect(() => follow(key), [key]);
  return useSyncExternalStore(hear, heldNow, () => NOTHING);
}

/** The same, without asking for anything: what another part of the page has read. */
export const useHeldKnown = (): HeldNow => useSyncExternalStore(hear, heldNow, () => NOTHING);

type Answer = { id: number; result?: unknown; error?: unknown };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/**
 * The archive node answers one address some 370 requests a minute and 40 questions a second, after the first 1,000. The
 * first of these are asked as fast as they come, and then so many a second that it never has to say no.
 */
const LANES = 14;
const BURST = 250;
const EACH_SECOND = 2;
/** Of questions it is a little less than it takes: one that is refused was asked for nothing. */
const CALLS = 900;
const CALLS_EACH_SECOND = 38;
/** Under this they are few: nextLooks() then asks what tells the most. */
const SHORT = 250;
let lanes = LANES;
let purse = { left: BURST, calls: CALLS, t: 0 };
/** Takes one request with so many questions out of what may be asked; with none it only says what that is now. */
const spend = (calls = 0): typeof purse => {
  const t = Date.now();
  const s = (t - purse.t) / 1000;
  return (purse = { left: Math.min(BURST, purse.left + s * EACH_SECOND) - (calls && 1), calls: Math.min(CALLS, purse.calls + s * CALLS_EACH_SECOND) - calls, t });
};
/** It said no: nothing is asked for a moment, longer each time, and then fewer at once. Those that were under way are the same no. */
let quiet = 0;
/** The questions in a row that nobody answered. */
let missed = 0;
let refused = 0;
const slower = (ms: number) => {
  if (Date.now() < quiet) return;
  lanes = Math.max(2, lanes - 2);
  quiet = Date.now() + Math.min(30_000, ms * 2 ** refused++);
};
/** The blocks asked about on this visit, by number. */
const hashes = new Map<number, string>();
type Call = readonly [method: string, params: readonly unknown[]];
type Asked = { calls: readonly Call[]; ms: number; done: (answers: unknown[]) => void; fail: (e: unknown) => void };
/** While there are this many requests to spare, each question goes by itself and is back the soonest. Then those that wait go as one, up to so many calls. */
const SPARE = 30;
const TOGETHER = 36;
/** And while there are more than these, no more than so many questions in one. */
const RICH = 100;
const FEW = 12;
const waiting: Asked[] = [];
let sending = false;
/** Sends what waits, as fast as the node takes it. */
async function send(): Promise<void> {
  if (sending) return;
  sending = true;
  while (waiting.length) {
    const { left, calls } = spend();
    const still = Math.max(quiet - Date.now(), ((1 - left) * 1000) / EACH_SECOND, ((waiting[0].calls.length - calls) * 1000) / CALLS_EACH_SECOND);
    if (still > 0) {
      await wait(still);
      continue;
    }
    const some = [waiting.shift()!];
    for (let n = some[0].calls.length; left < SPARE && waiting.length && (n += waiting[0].calls.length) <= TOGETHER; ) some.push(waiting.shift()!);
    spend(some.reduce((s, x) => s + x.calls.length, 0));
    void post(some);
  }
  sending = false;
}
async function post(some: readonly Asked[]): Promise<void> {
  try {
    const calls = some.flatMap((x) => x.calls);
    const res = await fetch(ARCHIVE_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: `[${calls.map(([m, p], i) => rpcBody(i, m, [...p])).join(",")}]`, signal: AbortSignal.timeout(Math.max(...some.map((x) => x.ms))) });
    if (!res.ok) {
      if (res.status === 429 || res.status === 503) slower(5_000);
      throw new Error(`past: HTTP ${res.status}`);
    }
    const all = new Map([(await res.json()) as Answer | Answer[]].flat().map((a) => [a.id, a]));
    const out = calls.map((_, i) => {
      const a = all.get(i);
      return !a || a.error ? undefined : (a.result ?? null);
    });
    if (out.includes(undefined)) slower(800);
    else {
      refused = 0;
      lanes = Math.min(LANES, lanes + 1);
    }
    let at = 0;
    for (const x of some) x.done(out.slice(at, (at += x.calls.length)));
  } catch (e) {
    for (const x of some) x.fail(e);
  }
}
/** What the archive node answers; undefined: it would not answer that one now. */
async function ask(calls: readonly Call[], ms = 12_000): Promise<unknown[]> {
  if (!calls.length) return [];
  // the node reads what is in one request one after the other (some 0.06 s for an account, where nobody asked before), and
  // refuses more than 50: so while there are requests to spare, many questions go as several at the same time
  const most = spend().left > RICH ? FEW : TOGETHER;
  if (calls.length > most) {
    const n = Math.ceil(calls.length / most);
    const parts = Array.from({ length: n }, (_, i) => calls.slice(Math.round((i * calls.length) / n), Math.round(((i + 1) * calls.length) / n)));
    return (await Promise.all(parts.map((p) => ask(p, ms)))).flat();
  }
  return new Promise<unknown[]>((done, fail) => {
    waiting.push({ calls, ms, done, fail });
    void send();
  });
}
/** The other public node keeps only the past few hours, and answers in a tenth of the time (0.15 s against 1 to 2, Dec 31, 2026): what is that new is asked there first. */
const LATELY = 900;
let newestSeen = Infinity;
async function askAt(blocks: readonly number[], calls: readonly Call[], ms?: number): Promise<unknown[]> {
  if (blocks.every((b) => b > newestSeen - LATELY) && calls.length <= TOGETHER) {
    const got = await askLight(calls).catch(() => [undefined]);
    if (!got.includes(undefined)) return got;
  }
  return ask(calls, ms);
}
const timeOf = (raw: unknown): number => Number(uintLE(raw as string) ?? 0);

const numberOf = (header: unknown): number => {
  if (!header) throw new Error("past: no answer");
  return parseInt((header as { number: string }).number, 16);
};
/** The names of blocks, however old: the quick node knows all of them. So many in one question. */
const NAMES = 1_000;
const naming = new Map<number, Promise<void>>();
const nameThem = async (blocks: readonly number[]): Promise<void> => {
  const one: Call = ["chain_getBlockHash", [blocks]];
  const [quick] = await askLight([one]).catch(() => [undefined]);
  const got = quick ?? (await ask([one]))[0];
  if (Array.isArray(got) && got.length === blocks.length) got.forEach((h, i) => typeof h === "string" && hashes.set(blocks[i], h));
};
/** Asks for the names that nobody asked for yet. */
const names = (blocks: readonly number[]): Promise<unknown> => {
  const all = [...new Set(blocks)].filter((b) => !hashes.has(b));
  const fresh = all.filter((b) => !naming.has(b));
  for (let i = 0; i < fresh.length; i += NAMES) {
    const part = fresh.slice(i, i + NAMES);
    const got = nameThem(part).finally(() => part.forEach((b) => naming.delete(b)));
    for (const b of part) naming.set(b, got);
  }
  return Promise.all(new Set(all.map((b) => naming.get(b))));
};
const hashesOf = async (blocks: readonly number[]): Promise<string[]> => {
  if (hashes.size > 50_000) hashes.clear();
  await names(blocks);
  const all = blocks.map((b) => hashes.get(b));
  if (all.includes(undefined)) throw new Error("past: no blocks");
  return all as string[];
};
/** The names of those that are likely to be asked about next. */
const ahead = (blocks: readonly number[]): void => void names(blocks).catch(() => undefined);
/** What came of it; nothing at all is a failure. */
const some = <T,>(got: readonly (T | null)[]): T[] => {
  const good = got.filter((x) => x !== null);
  if (got.length && !good.length) throw new Error("past: no answer");
  return good;
};
/** How often the wallet had signed and its free TAO at some blocks. */
async function readLooks(w: string, blocks: readonly number[]): Promise<Look[]> {
  const key = accountKey(bytesOf(w)!);
  const ids = await hashesOf(blocks);
  return some((await askAt(blocks, ids.map((h) => ["state_getStorage", [key, h]] as const))).map((a, i): Look | null => (a === undefined ? null : [blocks[i], signedOf(a), freeTao(a)])));
}
/** What the chain counts of a wallet's: token, validator, block, shares (lib/hub/myWallet.ts shareKeys). With whom a token is staked is known from the readings of all it held. */
const shares = new Map<string, Map<number, Map<string, Map<number, number>>>>();
/** Since which block there is nothing left under the older of the two places they can be at. */
const moved = new WeakMap<Map<number, number>, number>();
/** The wallets of which they could not be had: everything they held is read instead. */
const uncounted = new Set<string>();
/** The blocks at which everything a wallet held was read on this visit, and so with whom. */
const seenAt = new Map<string, Set<number>>();
const placed = (w: string, b: number, stakes: unknown): void => {
  seenAt.set(w, (seenAt.get(w) ?? new Set()).add(b));
  const mine = shares.get(w) ?? new Map<number, Map<string, Map<number, number>>>();
  shares.set(w, mine);
  for (const [n, hotkey] of placesOf(stakes)) {
    const all = mine.get(n) ?? new Map<string, Map<number, number>>();
    mine.set(n, all);
    if (!all.has(hotkey)) all.set(hotkey, new Map());
  }
};
const printsOf = (w: string): Prints => Object.assign((n: number) => {
  const all = [...(shares.get(w)?.get(n)?.values() ?? [])];
  if (!all.length || uncounted.has(w)) return null;
  return new Map([...all[0].keys()].filter((b) => all.every((x) => x.has(b))).map((b) => [b, all.map((x) => x.get(b)).join()]));
}, { all: (b: number) => seenAt.get(w)?.has(b) ?? false, asked: [...(shares.get(w)?.values() ?? [])].reduce((s, all) => [...all.values()].reduce((x, had) => x + had.size, s), 0) });
/** The shares of some tokens at some blocks. */
async function readShares(w: string, at: readonly (readonly [b: number, ns: readonly number[]])[]): Promise<void> {
  const raw = bytesOf(w)!;
  const each = at.flatMap(([b, ns]) => ns.flatMap((n) => [...(shares.get(w)?.get(n) ?? [])].filter(([, had]) => !had.has(b)).map(([hotkey, had]) => {
    const [now, old] = shareKeys(raw, hotkey, n);
    return { b, had, keys: b < SHARES_NEW ? [null, old] : b >= (moved.get(had) ?? Infinity) ? [now, null] : [now, old] };
  })));
  const ids = new Map((await hashesOf(at.map((x) => x[0]))).map((h, i) => [at[i][0], h]));
  const asked = new Map<Map<number, number>, Set<number>>();
  for (const { b, had } of each) asked.set(had, (asked.get(had) ?? new Set()).add(b));
  ahead([...asked].flatMap(([had, bs]) => (bs.size > 2 || had.size ? besideOf(had.keys(), bs) : [])).slice(0, NAMES));
  const got = await askAt(at.map((x) => x[0]), each.flatMap(({ b, keys }) => keys.filter((key) => key).map((key) => ["state_getStorage", [key, ids.get(b)]] as const)));
  let i = 0;
  some(each.map(({ b, had, keys }) => {
    const two = keys.map((key) => key && got[i++]);
    if (two.includes(undefined)) return null;
    if (keys[1] && !two[1] && b >= SHARES_NEW) moved.set(had, Math.min(b, moved.get(had) ?? b));
    return had.set(b, sharesOf(two));
  }));
}
/** Everything a wallet held at some blocks. `known`: when that was and what the account was then, where that is known already. */
async function readFulls(w: string, blocks: readonly number[], known: (b: number) => { t: number; x: number; f: number } | null = () => null): Promise<Full[]> {
  const ids = await hashesOf(blocks);
  const [account, stakes] = walletAsks(bytesOf(w)!);
  const each = blocks.map((b, i) => ({ b, is: known(b), h: ids[i] }));
  const got = await askAt(blocks, each.flatMap(({ is, h }) => [[stakes[0], [...stakes[1], h]] as const, ...(is ? [] : [["state_getStorage", [KEY.now, h]] as const, [account[0], [...account[1], h]] as const])]), 20_000);
  let at = 0;
  return some(each.map(({ b, is }) => {
    const [st, t, acc] = got.slice(at, (at += is ? 1 : 3));
    if (st === undefined || (!is && (!t || acc === undefined))) return null;
    const then = is ?? { t: timeOf(t), x: signedOf(acc), f: freeTao(acc) };
    placed(w, b, st);
    return short({ b, ...then, h: holdingsOf(then.f, stakesOf(st)) });
  }));
}
/** The names of the blocks that a first reading asks about next, while the newest one is on its way: a trip less. */
async function nameEarly(days: readonly number[]): Promise<number> {
  const [h] = await askLight([["chain_getHeader", []]]);
  const b = numberOf(h);
  const today = Math.floor(b / DEED_DAY);
  ahead([...Array.from({ length: DEED_DAYS }, (_, i) => (today - i) * DEED_DAY - 1), ...days.flatMap((d) => [0, 1, 2].map((more) => daysBefore(b + more, d)))].filter((x) => x > 0));
  return b;
}
/** The same at the newest block, in one trip: the node was asked which one before and after. */
async function readNewest(w: string): Promise<Full> {
  const calls: Call[] = [["chain_getHeader", []], ["state_getStorage", [KEY.now]], ...walletAsks(bytesOf(w)!), ["chain_getHeader", []]];
  for (const by of [askLight, askLight, ask]) {
    const [a, t, acc, st, b] = await by(calls, 20_000).catch(() => []);
    if (!a || !b || numberOf(a) !== numberOf(b) || !t || acc === undefined || st === undefined) continue;
    newestSeen = numberOf(a);
    placed(w, newestSeen, st);
    return short({ b: newestSeen, t: timeOf(t), x: signedOf(acc), f: freeTao(acc), h: holdingsOf(freeTao(acc), stakesOf(st)) });
  }
  throw new Error("past: no answer");
}
/** What some blocks' own events say they did to each of the wallets. `moved`: what the first one's TAO did in them. */
async function readActs(wallets: readonly string[], blocks: readonly number[], moved: (b: number) => number, codes: TapeCodes): Promise<{ w: string; act: Act }[]> {
  const ids = await hashesOf(blocks);
  const got = await askAt(blocks, [EVENTS_KEY, KEY.now].flatMap((key) => ids.map((h) => ["state_getStorage", [key, h]] as const)), 20_000);
  return some(blocks.map((b, i) => {
    const [raw, t] = [got[i], got[blocks.length + i]];
    if (!raw) return null;
    const bytes = bytesOfHex(String(raw));
    return wallets.map((w, j) => ({ w, act: { b, ...(t ? { t: timeOf(t) } : {}), m: actOf(bytes, codes, rawOfAddress(w), j ? 0 : moved(b)) } })).filter((x, j) => !j || x.act.m.length);
  })).flat();
}

/** Any wallet now, and as it was so many days ago (null: that day was not read): the wallet window's (whales/_components/useLook.ts). */
export async function readNow(w: string): Promise<Reading> {
  const got = await readWallet(w);
  return { t: Date.now(), x: got.signed, h: holdingsOf(got.free, got.stakes) };
}
export async function readWas(w: string, days: readonly number[]): Promise<(Reading | null)[]> {
  const [header] = await askLight([["chain_getHeader", []]]).then((got) => (got[0] ? got : ask([["chain_getHeader", []]])), () => ask([["chain_getHeader", []]]));
  const at = numberOf(header);
  const blocks = days.map((d) => Math.max(1, Math.round(at - (d * DAY_MS) / BLOCK_MS)));
  const got = await readFulls(w, blocks);
  return blocks.map((b) => got.find((r) => r.b === b) ?? null);
}

// ---------- before: the wallets' own books (lib/hub/walletBook.ts)

const DAY_MS = 86_400_000;
/** The first block a subnet's token could be held at (Feb 13, 2025): asked about one before it, the chain only fails. */
const FIRST_BLOCK = 4_920_360;
/** After the range on the screen, how much further back it goes while a coin it holds has no entry yet. */
const DEEPER = [30, 90, 365, 99_999] as const;
/** The node gave nothing at all: it is left alone for longer each time, and after the last of these until the next look at the wallet. */
const REST_MS = [1_000, 3_000, 8_000, 15_000] as const;
/** And after all of them. */
const AGAIN_MS = 30_000;
/** So often the same question goes unanswered before it is let go for this visit. */
const TRIES = 8;
/** The archive node can be a block or two behind the one the wallet was read from. */
const LAG_MS = 12_000;
/** What was found shows this often, and is kept: another page, or this one opened again, goes on from there. */
const TELL_MS = 700;

const isAct = (x: unknown): x is Act => typeof x === "object" && x !== null && Number.isFinite((x as Act).b) && Array.isArray((x as Act).m) && (x as Act).m.every((l) => Array.isArray(l) && l.length === 3 && l.every(Number.isFinite));
const isBook = (x: unknown): x is Kept => typeof x === "object" && x !== null && Array.isArray((x as Kept).looks) && (x as Kept).looks.every(isLook) && Array.isArray((x as Kept).fulls) && (x as Kept).fulls.every(isFull) && Array.isArray((x as Kept).acts) && (x as Kept).acts.every(isAct);
type Told = { books: ReadonlyMap<string, Kept>; /** Something is still being looked for, older trades once `busy` is null. */ deeper: boolean; failed: boolean };
const UNTOLD: Told = { books: new Map(), deeper: false, failed: false };
let told: Told | null = null;
/** What has been read so far, a moment ahead of what is shown. */
let reading = new Map<string, Kept>();
const listening = new Set<() => void>();
const fromStore = () => new Map(kept(BOOK_KEY, isBook));
const toldNow = (): Told => {
  if (told) return told;
  reading = fromStore();
  try {
    // the readings of before, that were kept in another way
    for (const old of ["swarm-bags-past", "swarm-bags-book"]) localStorage.removeItem(old);
  } catch {}
  return (told = { ...UNTOLD, books: new Map(reading) });
};
const tell = (next: Partial<Told>) => {
  told = { ...toldNow(), ...next };
  for (const l of listening) l();
};
let shownAt = 0;
/** Shows and keeps what was read. */
function show(more: Partial<Told> = {}): void {
  shownAt = Date.now();
  const mine = myWallets();
  if ([...wants.values()].some((x) => x.wallets.some((w) => mine.includes(w)))) keep(BOOK_KEY, Object.fromEntries([...reading].filter(([w]) => mine.includes(w)).map(([w, k]) => [w, thin(k)])));
  tell({ books: new Map(reading), ...more });
}
/** What another tab has read is shown here too. */
const other = (e: StorageEvent) => {
  if (e.key !== BOOK_KEY || here) return;
  reading = new Map([...reading, ...fromStore()]);
  tell({ books: new Map(reading), failed: false });
};
const listen = (l: () => void) => {
  if (!listening.size) addEventListener("storage", other);
  listening.add(l);
  return () => {
    listening.delete(l);
    if (!listening.size) removeEventListener("storage", other);
  };
};

type Want = { wallets: readonly string[]; days: number; px: (n: number) => number; codes: () => TapeCodes; /** The range and nothing before it: not where what was held in it came from. */ shallow: boolean };
const wants = new Map<string, Want>();
/** When a wallet was last read at the archive's newest block. */
const fresh = new Map<string, number>();
/** The block so many days before the newest one of a book, at which its reading ends: the same one for a while, so that what is known of it stays of use. */
const daysBefore = (b: number, days: number): number => Math.max(FIRST_BLOCK, Math.floor((b - (days * DAY_MS) / BLOCK_MS) / 64) * 64);
const blockOf = (k: Kept, days: number): number => daysBefore(k.fulls[k.fulls.length - 1].b, days);
/** Where the past that came with the site ends (lib/hub/whaleBooks.ts): up to there it was gone through to the end once, and what that didn't explain isn't looked for again on every visit. */
const settled = new Map<string, number>();
/** From where on a wallet is read for a range of so many days. */
const fromOf = (w: string, k: Kept, days: number): number => Math.max(blockOf(k, days), settled.get(w) ?? 0);
/** Whether everything since `from` was read. */
function isDone(w: string, k: Kept, from: number, px: (n: number) => number, rough: boolean): boolean {
  if (nextLooks(lineOf(k), from).length || nextActs(k, from).length) return false;
  const { fulls, prints } = nextHeld(k, from, px, rough, printsOf(w));
  return !fulls.length && !prints.size;
}

/**
 * What our server's notes say each wallet did (lib/hub/deeds.ts), so that it need not be looked for. They come by the day,
 * the same for everybody, and the wallet is looked up in them here: its address goes nowhere.
 */
type Noted = Own & {
  /** The days that were asked for. */
  days: ReadonlySet<number>;
  /** The lists (deeds.ts packList) that were, the days they know of, and those on which it did something: the others need not be asked for. */
  lists: ReadonlySet<number>;
  whole: ReadonlySet<number>;
  did: ReadonlySet<number>;
};
const noted = new Map<string, Noted>();
const NOBODYS = new Set<number>();
const notesOf = (w: string): Noted => noted.get(w) ?? { ...NO_NOTES, days: NOBODYS, lists: NOBODYS, whole: NOBODYS, did: NOBODYS };
/** On somebody's first visit the notes of this many days are asked for before anything else is known, where no list says which. */
const FIRST_DAYS = 7;
/** And no more of them at once than this. */
const DAYS_AT_ONCE = 8;
const newestOf = (k: Kept): number => k.fulls[k.fulls.length - 1]?.b ?? 0;
async function readDays(w: string, days: readonly number[], newest: number): Promise<void> {
  const had = notesOf(w);
  noted.set(w, { ...had, days: new Set([...had.days, ...days]) });
  const key = deedKey(rawOfAddress(w));
  await Promise.all(days.map(async (d) => {
    const b = await dayNotes(d, newest);
    if (!b) return;
    noted.set(w, { ...notesOf(w), ...joinOwn([notesOf(w), ownOf(b, key)]) });
    put(w, []);
  }));
}
/** What the lists say: on which days there is anything to read of it, and that on the others there was nothing. */
async function readLists(w: string, ns: readonly number[]): Promise<void> {
  noted.set(w, { ...notesOf(w), lists: new Set([...notesOf(w).lists, ...ns]) });
  const key = deedKey(rawOfAddress(w));
  await Promise.all(ns.map(async (n) => {
    const b = await dayList(n);
    if (!b) return;
    const [did, whole] = [listedIn(b, key)].flatMap((x) => [x.did, x.whole]).map((l) => l.map((i) => n * LIST_DAYS + i));
    const had = notesOf(w);
    const idle = whole.filter((d) => !did.includes(d)).map((d) => [d * DEED_DAY, (d + 1) * DEED_DAY - 1] as const);
    noted.set(w, { ...had, ...joinOwn([had, { deeds: NO_NOTES.deeds, told: idle }]), whole: new Set([...had.whole, ...whole]), did: new Set([...had.did, ...did]) });
    put(w, []);
  }));
}

let warm = false;
/** Where somebody is about to open a wallet (`whales`: a big one): what every first reading needs is here by then, and no wallet is named for it. */
export function useWarmPast(whales = false): void {
  useEffect(() => {
    if (warm || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const id = setTimeout(() => {
      warm = true;
      if (whales) void whaleBooks();
      nameEarly(DEEPER).then((b) => {
        const today = Math.floor(b / DEED_DAY);
        void dayNotes(today, b);
        for (const n of new Set([today, today - 30].map((d) => Math.floor(d / LIST_DAYS)))) void dayList(n);
      }, () => (warm = false));
    }, 800);
    return () => clearTimeout(id);
  }, [whales]);
}

/** Somebody else's wallets whose past was looked for among the books that came with the site (lib/hub/whaleBooks.ts). */
const booked = new Set<string>();
/** So many full readings at once, so that there is always room for the quick questions. */
const FULLS = 10;
/** The accounts one question asks about, where the blocks are known. */
const SIDES = 40;
/** And of the shares of how many tokens, at how many blocks. */
const COUNTS = 24;
/** What is being asked right now, and how often a question went unanswered. */
const busy = new Map<string, Set<number>>();
const tries = new Map<string, number>();
/** Those that failed the last time; and whether one of them was let go in this reading. */
const lost = new Set<string>();
let gaveUp = false;
/** Trades from before the range that nobody answered for are asked about again this often, while the page is open. */
const ROUNDS = 5;
let rounds = 0;
type Job = { key: string; /** One of a kind at a time. */ lead?: boolean; run: () => Promise<void> };
/** What the chain itself said of each wallet, without what the notes made of it; `made`: the reading that came of the two. */
const chain = new Map<string, { made: Kept; real: Kept }>();
/** With what was just read, and what the notes make of it: each known block is one more they may lead to. The notes' TAO is right to a fee only, so what they say is worked out anew from what is known for certain each time. */
function put(w: string, looks: readonly Look[], fulls: readonly Full[] = [], acts: readonly Act[] = []): void {
  const [had, was] = [chain.get(w), reading.get(w)];
  const real = withRead((had && had.made === was ? had.real : was) ?? NO_BOOK, looks, fulls, acts);
  let k = real;
  const { deeds } = notesOf(w);
  const line = lineOf(k);
  if (deeds.size && line.length > 1) {
    const have = new Set(k.acts.map((a) => a.b));
    const said = [...deeds].flatMap(([b, d]): Act[] => (have.has(b) || b <= line[0][0] || b > line[line.length - 1][0] ? [] : [{ b, ...(d.t ? { t: d.t } : {}), m: d.m }]));
    const sides = toldLooks(line, 0, deeds);
    if (said.length || sides.length) k = withRead(k, sides, [], said);
  }
  chain.set(w, { made: k, real });
  reading.set(w, k);
}
/** The next thing to read, the screen's range first; null: nothing is missing that is not being asked. `led`: somebody is after the newest trade already. */
function next(led: boolean): Job | null {
  // the longest range first: it has the others in it
  const all = [...wants.values()].sort((a, b) => b.days - a.days);
  const given = (key: string) => (tries.get(key) ?? 0) >= TRIES;
  const job = (kind: string, w: string, blocks: readonly number[], run: Job["run"], lead = false): Job | null => {
    const key = `${kind} ${w} ${blocks[0]}`;
    if (given(key)) {
      if (lost.has(key)) gaveUp = true;
      return null;
    }
    const mine = busy.get(`${kind} ${w}`) ?? new Set();
    busy.set(`${kind} ${w}`, mine);
    for (const b of blocks) mine.add(b);
    return { key, lead, run: () => run().finally(() => blocks.forEach((b) => mine.delete(b))) };
  };
  const asked = (kind: string, w: string): ReadonlySet<number> => busy.get(`${kind} ${w}`) ?? new Set();
  for (const deep of [false, true])
    for (const want of all)
      for (const w of want.wallets) {
        const now = heldNow().now.get(w);
        const k = reading.get(w) ?? NO_BOOK;
        const note = notesOf(w);
        if ((now ? !upToDate(k, now, want.px) : !k.fulls.length) && Date.now() - (fresh.get(w) ?? 0) > LAG_MS && !asked("now", w).size) {
          const got = job("now", w, [0], async () => {
            if (!k.fulls.length) void nameEarly([want.days, ...DEEPER]).catch(() => undefined);
            put(w, [], [await readNewest(w)]);
            fresh.set(w, Date.now());
          });
          if (got) return got;
        }
        // a big wallet's past came with the site: from there on it's what happened since
        if (!want.shallow && !booked.has(w) && !myWallets().includes(w)) {
          const got = job("book", w, [0], async () => {
            booked.add(w);
            const book = await bookOfWhale(w);
            if (!book) return;
            settled.set(w, book.fulls[book.fulls.length - 1].b);
            put(w, book.looks, book.fulls, book.acts);
          });
          if (got) return got;
        }
        if (!now || !k.fulls.length || asked("book", w).size) continue;
        let before = false;
        for (const days of !deep ? [want.days] : want.shallow ? [] : [want.days, ...DEEPER.filter((d) => d > want.days)]) {
          if (before && wholeStory(k, want.px, blockOf(k, want.days))) break;
          const rough = days === want.days;
          const from = fromOf(w, k, days);
          const line = lineOf(k);
          const newest = newestOf(k);
          const today = Math.floor(newest / DEED_DAY);
          const began = line[0][0] <= from;
          const noting = asked("notes", w);
          // what the notes can have of it. Who did something on which day is asked first: then nothing but those days is, and the chain not at all which ones they are
          const first = Math.max(today - DEED_DAYS + 1, notedSince(), Math.floor(from / DEED_DAY));
          const listing = asked("list", w).size > 0;
          // and the account where they end: what they say leads up to there
          const open = listing || noting.size ? [] : note.told.flatMap(([a, b]) => [a - 1, b]).filter((b) => b > from && b < newest && !knownAt(line, b));
          const ends = open.filter((b) => !asked("look", w).has(b));
          const ending = open.length > 0 && !(ends.length && given(`look ${w} ${ends[0]}`));
          const about = { ...note, asked: note.days, recent: FIRST_DAYS, pending: noting.size > 0 || ending, listing };
          const lists = longIn(line, from, first * DEED_DAY, DEED_DAY) ? Array.from({ length: Math.floor(today / LIST_DAYS) - Math.floor(first / LIST_DAYS) + 1 }, (_, i) => Math.floor(today / LIST_DAYS) - i).filter((n) => !note.lists.has(n)) : [];
          // the account where the range begins, where the longer ranges begin (how often it had signed by then says how far
          // back it has to go), and at the end of every day that the notes don't lead over
          const some = daysToRead(line, from, first, today, DEED_DAY, about);
          const marks = [...some.looks, ...(!began && rough ? DEEPER.map((d) => blockOf(k, d)).filter((b) => b < from) : [])];
          const starts = marks.filter((b) => !asked("look", w).has(b)).sort((a, b) => b - a).slice(0, SIDES);
          const older = some.notes.slice(0, DAYS_AT_ONCE);
          const waits = (a: number, b: number) => listing || ending || [...noting].some((d) => d >= Math.floor((a + 1) / DEED_DAY) && d <= Math.floor(b / DEED_DAY));
          // the first time it goes further back, what was held at the start of each part of that is asked at once: it says how far back there is anything to find
          const far = !rough && k.fulls[0].b > from ? DEEPER.filter((d) => d >= days).map((d) => blockOf(k, d)) : null;
          // the node takes such readings of one question one after the other, a second each at times: each by itself, unless they are many
          // and until the notes are in, or the account at the start of each day, nobody knows whether there is anything the trades don't explain
          const early = listing || about.pending || marks.length > 0 || !began;
          const held = far || early ? { fulls: far ?? (k.fulls[0].b > from ? [from] : []), prints: new Map<number, readonly number[]>() } : nextHeld(k, from, want.px, rough, printsOf(w));
          const whole = held.fulls.filter((b) => !asked("full", w).has(b));
          const fulls = asked("full", w).size < FULLS ? whole.slice(0, Math.min(6, Math.ceil(whole.length / LANES))) : [];
          const counts: (readonly [number, readonly number[]])[] = [];
          let many = 0;
          for (const x of held.prints) if (!asked("count", w).has(x[0]) && (!many || many + x[1].length <= COUNTS)) many += counts.push(x) && x[1].length;
          const found = nextActs(k, from).filter((b) => !asked("act", w).has(b));
          const acts = found.slice(0, found.length > 6 ? 3 : 1);
          const looks = began ? [!led, false].map((lead) => ({ lead, blocks: nextLooks(line, from, lead, asked("look", w), waits, (b) => hashes.has(b), spend().calls < SHORT).filter((b) => b <= newest) })).find((x) => x.blocks.length) : null;
          const got = (lists.length ? job("list", w, lists, () => readLists(w, lists)) : null)
            ?? (older.length ? job("notes", w, older, () => readDays(w, older, newest)) : null)
            ?? (starts.length ? job("look", w, starts, async () => put(w, await readLooks(w, starts))) : null)
            ?? (ends.length ? job("look", w, ends, async () => put(w, await readLooks(w, ends))) : null)
            ?? (acts.length ? job("act", w, acts, async () => {
            const at = new Map(lineOf(k).map((l) => [l[0], l[2]]));
            for (const x of await readActs([w, ...want.wallets.filter((y) => y !== w && reading.has(y))], acts, (b) => (at.get(b) ?? 0) - (at.get(b - 1) ?? 0), want.codes()))
              // tokens another of the member's own wallets got in it: that one signed nothing, so nothing else tells
              put(x.w, x.w === w ? [] : await readLooks(x.w, [x.act.b - 1, x.act.b]), [], [x.act]);
          }) : null)
            ?? (counts.length ? (job("count", w, counts.map((x) => x[0]), () => readShares(w, counts)) ?? (void uncounted.add(w), null)) : null)
            ?? (fulls.length ? job("full", w, fulls, async () => put(w, [], await readFulls(w, fulls, (b) => standing(k, b)))) : null)
            ?? (looks ? job("look", w, looks.blocks, async () => {
              ahead(aheadOf(line, looks.blocks));
              put(w, await readLooks(w, looks.blocks));
            }, looks.lead) : null);
          if (got) return got;
          // the part before it waits until this one is whole, unless it's needed for certain
          if (isDone(w, k, from, want.px, rough)) before = true;
          else if (deep && goesOn(k, from, want.px)) before = false;
          else break;
        }
      }
  return null;
}

let digging = false;
/** This page is the one that reads. */
let here = false;
/** Reads until nothing is missing, a few questions at a time; a hidden page stops. */
async function readAll(): Promise<void> {
  const running = new Map<Promise<void>, Job>();
  /** So many times in a row nothing came back; `since`: what was asked before the last of them says nothing new. */
  missed = 0;
  let since = 0;
  tries.clear();
  lost.clear();
  gaveUp = false;
  while (document.visibilityState === "visible") {
    const still = quiet - Date.now();
    for (let job; still <= 0 && running.size < lanes && (job = next([...running.values()].some((j) => j.lead))); ) {
      const mine = job;
      const began = Date.now();
      const run: Promise<void> = mine.run().then(
        () => {
          missed = 0;
          lost.delete(mine.key);
          // no question is of use twice in one reading, but for what the wallet has now
          if (mine.key.startsWith("now ")) tries.delete(mine.key);
          else tries.set(mine.key, (tries.get(mine.key) ?? 0) + 1);
        },
        () => {
          tries.set(mine.key, (tries.get(mine.key) ?? 0) + 1);
          lost.add(mine.key);
          if (began < since) return;
          since = Date.now();
          quiet = Math.max(quiet, since + REST_MS[Math.min(missed++, REST_MS.length - 1)]);
        },
      ).finally(() => void running.delete(run));
      running.set(run, mine);
    }
    if (missed > REST_MS.length + 2) return show({ failed: true, deeper: false });
    if (!running.size && still <= 0) {
      // what went unanswered every time: asked again in a while. A wallet that isn't read yet as it is now only waits for that
      const now = heldNow().now;
      const left = [...wants.values()].some((x) => x.wallets.some((w) => now.has(w) && reading.get(w)?.fulls.length && !isDone(w, reading.get(w)!, fromOf(w, reading.get(w)!, x.days), x.px, true)));
      return left || (gaveUp && rounds++ < ROUNDS) ? show({ failed: true, deeper: false }) : undefined;
    }
    await Promise.race([...running.keys(), ...(still > 0 ? [wait(Math.min(still, 1_000))] : [])]);
    if (Date.now() - shownAt > TELL_MS) show({ failed: false, deeper: true });
  }
}
/** One page at a time reads; the others show what it finds, and go on where it stopped. */
async function dig(): Promise<void> {
  if (digging) return;
  digging = true;
  const run = async () => {
    here = true;
    toldNow();
    // another page may have come further
    const far = (k: Kept | undefined) => (k ? (k.fulls[k.fulls.length - 1]?.b ?? 0) * 1e4 + k.looks.length + k.acts.length : 0);
    for (const [w, k] of fromStore()) if (far(k) > far(reading.get(w))) reading.set(w, k);
    await readAll();
  };
  try {
    if (navigator.locks) await navigator.locks.request("swarm-bags", run);
    else await run();
  } finally {
    digging = here = false;
    if (told && (told.deeper || [...reading].some(([w, k]) => told!.books.get(w) !== k))) show({ deeper: false });
  }
}

export type Past = Told & { /** Still reading what the screen shows: the part that is done, 0 to 1. */ busy: number | null; /** All the wallets held can be drawn over the range, though not every trade in it is known yet. */ line: boolean };
/** What is known of the wallets' past in this browser, without asking for more. */
export const useBooks = (): ReadonlyMap<string, Kept> => useSyncExternalStore(listen, toldNow, () => UNTOLD).books;
/** Everything the wallets held and did over so many days, and after that until every coin's entry is known (`shallow`: not that). `px`: each token's price in TAO, to know a big change from a small one. */
export function usePast(wallets: readonly string[], now: ReadonlyMap<string, Reading>, days: number, px: (n: number) => number, codes: TapeCodes, shallow = false): Past {
  const all = useSyncExternalStore(listen, toldNow, () => UNTOLD);
  const { books, failed } = all;
  const id = useId();
  const last = useRef({ px, codes });
  useEffect(() => {
    last.current = { px, codes };
  });
  const key = wallets.join();
  useEffect(() => {
    if (!key) return;
    wants.set(id, { wallets: key.split(","), days, px: (n) => last.current.px(n), codes: () => last.current.codes, shallow });
    void dig();
    // the signal is back: the questions that failed without it don't count
    const back = () => {
      quiet = missed = 0;
      void dig();
    };
    addEventListener("online", back);
    return () => {
      wants.delete(id);
      removeEventListener("online", back);
    };
  }, [id, key, days, shallow]);
  useEffect(() => {
    if (!failed) return;
    const t = setTimeout(() => void dig(), AGAIN_MS);
    return () => clearTimeout(t);
  }, [failed, books]);
  useEffect(() => {
    void dig();
    // one more look when the archive had not come as far as the wallet's own reading
    const t = setTimeout(() => void dig(), LAG_MS + 1_000);
    return () => clearTimeout(t);
  }, [now]);
  const { left, line } = useMemo(() => {
    const each = wallets.map((w) => {
      const k = books.get(w);
      if (!k?.fulls.length) return { part: 0, line: false };
      const from = fromOf(w, k, days);
      return { part: isDone(w, k, from, px, true) ? 1 : Math.min(0.97, doneOf(k, from)), line: k.fulls[0].b <= blockOf(k, days) };
    });
    return { left: each.some((x) => x.part < 1) ? each.reduce((s, x) => s + x.part, 0) / each.length : null, line: each.every((x) => x.line) };
  }, [wallets, books, days, px]);
  return { ...all, busy: left, line };
}

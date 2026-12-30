"use client";

import { useEffect, useId, useMemo, useRef, useSyncExternalStore } from "react";
import { holdingsOf, type Holding, type Reading } from "@/lib/hub/bags";
import { ARCHIVE_HTTP, KEY, rpcBody, uintLE } from "@/lib/hub/burnsLive";
import { accountKey, bytesOf, freeTao, signedOf, stakesOf, walletAsks } from "@/lib/hub/myWallet";
import { EVENTS_KEY, actOf, bytesOfHex, rawOfAddress, type TapeCodes } from "@/lib/hub/tape";
import { NO_BOOK, aheadOf, doneOf, gridOf, lineOf, nextActs, nextFulls, nextLooks, standing, thin, upToDate, wholeStory, withRead, type Act, type Full, type Kept, type Look } from "@/lib/hub/walletBook";
import { readAccounts, readOwed, readWallet } from "../../terminal/_components/wallet";
import { myWallets } from "./store";

// What the member's wallets hold now, held before and traded (Dec 28 and 29, 2026), read by their own browser from
// Bittensor's public nodes: the addresses go nowhere else. The past never changes, so what was read once is kept in the
// browser, and a visit reads only what is new. Of anybody else's wallet (a whale's, whales/_components/WhalePort.tsx) nothing
// is kept: it is known until the page closes, and what is kept of the member's own stays as it is.
const NOW_KEY = "swarm-bags-now";
const BOOK_KEY = "swarm-bags-acts";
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
    // a trade shows in what the wallet signed: all it holds is read again at once, not two minutes later
    const peek = () => {
      if (document.visibilityState !== "visible") return;
      if (++turn >= ALL_EVERY) return all();
      readAccounts(names).then((got) => read(names.filter((w, i) => got[i] && seen.has(w) && seen.get(w) !== mark(got[i]))), () => undefined);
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
const LANES = 8;
const BURST = 150;
const EACH_SECOND = 3.3;
let lanes = LANES;
let purse = { left: BURST, t: 0 };
const spend = (by: number): number => {
  const t = Date.now();
  purse = { left: Math.min(BURST, purse.left + ((t - purse.t) / 1000) * EACH_SECOND) - by, t };
  return purse.left;
};
/** It said no: nothing is asked for a moment, longer each time, and then fewer at once. Those that were under way are the same no. */
let quiet = 0;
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
const waiting: Asked[] = [];
let sending = false;
/** Sends what waits, as fast as the node takes it. */
async function send(): Promise<void> {
  if (sending) return;
  sending = true;
  while (waiting.length) {
    const left = spend(0);
    const still = Math.max(quiet - Date.now(), ((1 - left) * 1000) / EACH_SECOND);
    if (still > 0) {
      await wait(still);
      continue;
    }
    const some = [waiting.shift()!];
    for (let n = some[0].calls.length; left < SPARE && waiting.length && (n += waiting[0].calls.length) <= TOGETHER; ) some.push(waiting.shift()!);
    spend(1);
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
/** What the archive node answers; undefined: it would not answer that one now. `ahead`: blocks whose names come along, for the next questions. */
async function ask(calls: readonly Call[], ms = 12_000, ahead: readonly number[] = []): Promise<unknown[]> {
  const names = [...new Set(ahead)].filter((b) => !hashes.has(b));
  const all = await new Promise<unknown[]>((done, fail) => {
    waiting.push({ calls: names.length ? [...calls, ["chain_getBlockHash", [names]]] : calls, ms, done, fail });
    void send();
  });
  if (names.length) {
    const got = all.pop();
    if (Array.isArray(got) && got.length === names.length) got.forEach((h, i) => typeof h === "string" && hashes.set(names[i], h));
  }
  return all;
}
const timeOf = (raw: unknown): number => Number(uintLE(raw as string) ?? 0);

const numberOf = (header: unknown): number => {
  if (!header) throw new Error("past: no answer");
  return parseInt((header as { number: string }).number, 16);
};
/** The chain's last block. */
const head = async (): Promise<number> => numberOf((await ask([["chain_getHeader", []]]))[0]);
const hashesOf = async (blocks: readonly number[]): Promise<string[]> => {
  if (hashes.size > 50_000) hashes.clear();
  if (blocks.some((b) => !hashes.has(b))) await ask([], undefined, blocks);
  const all = blocks.map((b) => hashes.get(b));
  if (all.includes(undefined)) throw new Error("past: no blocks");
  return all as string[];
};
/** What came of it; nothing at all is a failure. */
const some = <T,>(got: readonly (T | null)[]): T[] => {
  const good = got.filter((x) => x !== null);
  if (got.length && !good.length) throw new Error("past: no answer");
  return good;
};
/** How often the wallet had signed and its free TAO at some blocks. */
async function readLooks(w: string, blocks: readonly number[], ahead?: readonly number[]): Promise<Look[]> {
  const key = accountKey(bytesOf(w)!);
  const ids = await hashesOf(blocks);
  return some((await ask(ids.map((h) => ["state_getStorage", [key, h]] as const), undefined, ahead)).map((a, i): Look | null => (a === undefined ? null : [blocks[i], signedOf(a), freeTao(a)])));
}
/** Everything a wallet held at some blocks. `known`: when that was and what the account was then, where that is known already. */
async function readFulls(w: string, blocks: readonly number[], known: (b: number) => { t: number; x: number; f: number } | null = () => null): Promise<Full[]> {
  const ids = await hashesOf(blocks);
  const [account, stakes] = walletAsks(bytesOf(w)!);
  const each = blocks.map((b, i) => ({ b, is: known(b), h: ids[i] }));
  const got = await ask(each.flatMap(({ is, h }) => [[stakes[0], [...stakes[1], h]] as const, ...(is ? [] : [["state_getStorage", [KEY.now, h]] as const, [account[0], [...account[1], h]] as const])]), 20_000);
  let at = 0;
  return some(each.map(({ b, is }) => {
    const [st, t, acc] = got.slice(at, (at += is ? 1 : 3));
    if (st === undefined || (!is && (!t || acc === undefined))) return null;
    const then = is ?? { t: timeOf(t), x: signedOf(acc), f: freeTao(acc) };
    return short({ b, ...then, h: holdingsOf(then.f, stakesOf(st)) });
  }));
}
/** The same at the newest block, in one trip: the node was asked which one before and after. */
async function readNewest(w: string): Promise<Full> {
  const [a, t, acc, st, b] = await ask([["chain_getHeader", []], ["state_getStorage", [KEY.now]], ...walletAsks(bytesOf(w)!), ["chain_getHeader", []]], 20_000);
  if (numberOf(a) !== numberOf(b) || !t || acc === undefined || st === undefined) throw new Error("past: no answer");
  return short({ b: numberOf(a), t: timeOf(t), x: signedOf(acc), f: freeTao(acc), h: holdingsOf(freeTao(acc), stakesOf(st)) });
}
/** What some blocks' own events say they did to each of the wallets. `moved`: what the first one's TAO did in them. */
async function readActs(wallets: readonly string[], blocks: readonly number[], moved: (b: number) => number, codes: TapeCodes): Promise<{ w: string; act: Act }[]> {
  const ids = await hashesOf(blocks);
  const raws = await ask(ids.map((h) => ["state_getStorage", [EVENTS_KEY, h]] as const), 20_000);
  return some(raws.map((raw, i) => {
    if (!raw) return null;
    const bytes = bytesOfHex(String(raw));
    return wallets.map((w, j) => ({ w, act: { b: blocks[i], m: actOf(bytes, codes, rawOfAddress(w), j ? 0 : moved(blocks[i])) } })).filter((x, j) => !j || x.act.m.length);
  })).flat();
}

/** Any wallet now, and as it was so many days ago (null: that day was not read): the wallet window's (whales/_components/useLook.ts). */
export async function readNow(w: string): Promise<Reading> {
  const got = await readWallet(w);
  return { t: Date.now(), x: got.signed, h: holdingsOf(got.free, got.stakes) };
}
export async function readWas(w: string, days: readonly number[]): Promise<(Reading | null)[]> {
  const at = await head();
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

type Want = { wallets: readonly string[]; days: number; px: (n: number) => number; codes: () => TapeCodes };
const wants = new Map<string, Want>();
/** When a wallet was last read at the archive's newest block. */
const fresh = new Map<string, number>();
/** The block so many days before the newest one of a book, at which its reading ends. */
const blockOf = (k: Kept, days: number): number => {
  const last = k.fulls[k.fulls.length - 1];
  return Math.max(FIRST_BLOCK, Math.round(last.b - (days * DAY_MS) / BLOCK_MS));
};
/** Whether everything since `from` was read. */
const isDone = (k: Kept, from: number, px: (n: number) => number, rough: boolean): boolean => !nextLooks(lineOf(k), from).length && !nextActs(k, from).length && !nextFulls(k, from, px, rough).length;

/** What is being asked right now, and how often a question went unanswered. */
const busy = new Map<string, Set<number>>();
const tries = new Map<string, number>();
type Job = { key: string; /** One of a kind at a time. */ lead?: boolean; run: () => Promise<void> };
const put = (w: string, looks: readonly Look[], fulls: readonly Full[] = [], acts: readonly Act[] = []) => void reading.set(w, withRead(reading.get(w) ?? NO_BOOK, looks, fulls, acts));
/** The next thing to read, the screen's range first; null: nothing is missing that is not being asked. `led`: somebody is after the newest trade already. */
function next(led: boolean): Job | null {
  // the longest range first: it has the others in it
  const all = [...wants.values()].sort((a, b) => b.days - a.days);
  const given = (key: string) => (tries.get(key) ?? 0) >= TRIES;
  const job = (kind: string, w: string, blocks: readonly number[], run: Job["run"], lead = false): Job | null => {
    const key = `${kind} ${w} ${blocks[0]}`;
    if (given(key)) return null;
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
        if (!now) continue;
        const k = reading.get(w) ?? NO_BOOK;
        if (!upToDate(k, now, want.px) && Date.now() - (fresh.get(w) ?? 0) > LAG_MS && !asked("now", w).size) {
          const got = job("now", w, [0], async () => {
            put(w, [], [await readNewest(w)]);
            fresh.set(w, Date.now());
            const k = reading.get(w)!;
            const from = blockOf(k, want.days);
            await hashesOf([...nextFulls(k, from, want.px, true), ...gridOf(lineOf(k), from)]);
          });
          if (got) return got;
        }
        if (!k.fulls.length) continue;
        let before = false;
        for (const days of deep ? [want.days, ...DEEPER.filter((d) => d > want.days)] : [want.days]) {
          if (before && wholeStory(k, want.px, blockOf(k, want.days))) break;
          const rough = days === want.days;
          const from = blockOf(k, days);
          const fulls = nextFulls(k, from, want.px, rough).filter((b) => !asked("full", w).has(b)).slice(0, k.fulls[0].b <= from ? 6 : 1);
          const found = nextActs(k, from).filter((b) => !asked("act", w).has(b));
          const acts = found.slice(0, found.length > 6 ? 3 : 1);
          const looks = [!led, false].map((lead) => ({ lead, blocks: nextLooks(lineOf(k), from, lead, asked("look", w)).filter((b) => b <= k.fulls[k.fulls.length - 1].b) })).find((x) => x.blocks.length);
          const got = (acts.length ? job("act", w, acts, async () => {
            const at = new Map(lineOf(k).map((l) => [l[0], l[2]]));
            for (const x of await readActs([w, ...want.wallets.filter((y) => y !== w && reading.has(y))], acts, (b) => (at.get(b) ?? 0) - (at.get(b - 1) ?? 0), want.codes()))
              // tokens another of the member's own wallets got in it: that one signed nothing, so nothing else tells
              put(x.w, x.w === w ? [] : await readLooks(x.w, [x.act.b - 1, x.act.b]), [], [x.act]);
          }) : null)
            ?? (fulls.length ? job("full", w, fulls, async () => put(w, [], await readFulls(w, fulls, (b) => standing(k, b)))) : null)
            ?? (looks ? job("look", w, looks.blocks, async () => put(w, await readLooks(w, looks.blocks, aheadOf(lineOf(k), looks.blocks))), looks.lead) : null);
          if (got) return got;
          // the part before it waits until this one is whole
          if (!isDone(k, from, want.px, rough)) break;
          before = true;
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
  let missed = 0;
  let since = 0;
  tries.clear();
  while (document.visibilityState === "visible") {
    const still = quiet - Date.now();
    for (let job; still <= 0 && running.size < lanes && (job = next([...running.values()].some((j) => j.lead))); ) {
      const mine = job;
      const began = Date.now();
      const run: Promise<void> = mine.run().then(
        () => {
          missed = 0;
          // no question is of use twice in one reading, but for what the wallet has now
          if (mine.key.startsWith("now ")) tries.delete(mine.key);
          else tries.set(mine.key, (tries.get(mine.key) ?? 0) + 1);
        },
        () => {
          tries.set(mine.key, (tries.get(mine.key) ?? 0) + 1);
          if (began < since) return;
          since = Date.now();
          quiet = Math.max(quiet, since + REST_MS[Math.min(missed++, REST_MS.length - 1)]);
        },
      ).finally(() => void running.delete(run));
      running.set(run, mine);
    }
    if (missed > REST_MS.length + 2) return show({ failed: true, deeper: false });
    if (!running.size && still <= 0) {
      // what went unanswered every time: asked again at the next look at the wallet
      const left = [...wants.values()].some((x) => x.wallets.some((w) => reading.get(w)?.fulls.length && !isDone(reading.get(w)!, blockOf(reading.get(w)!, x.days), x.px, true)));
      return left ? show({ failed: true, deeper: false }) : undefined;
    }
    await Promise.race([...running.keys(), ...(still > 0 ? [wait(still)] : [])]);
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
/** Everything the wallets held and did over so many days, and after that until every coin's entry is known. `px`: each token's price in TAO, to know a big change from a small one. */
export function usePast(wallets: readonly string[], now: ReadonlyMap<string, Reading>, days: number, px: (n: number) => number, codes: TapeCodes): Past {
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
    wants.set(id, { wallets: key.split(","), days, px: (n) => last.current.px(n), codes: () => last.current.codes });
    void dig();
    return () => void wants.delete(id);
  }, [id, key, days]);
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
      const from = blockOf(k, days);
      return { part: isDone(k, from, px, true) ? 1 : Math.min(0.97, doneOf(k, from)), line: k.fulls[0].b <= from };
    });
    return { left: each.some((x) => x.part < 1) ? each.reduce((s, x) => s + x.part, 0) / each.length : null, line: each.every((x) => x.line) };
  }, [wallets, books, days, px]);
  return { ...all, busy: left, line };
}

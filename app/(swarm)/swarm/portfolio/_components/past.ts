"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { holdingsOf, type Holding, type Reading } from "@/lib/hub/bags";
import { ARCHIVE_HTTP, KEY, rpcBody, uintLE } from "@/lib/hub/burnsLive";
import { accountKey, bytesOf, freeTao, signedOf, stakesOf, walletAsks } from "@/lib/hub/myWallet";
import { EVENTS_KEY, bytesOfHex, rawOfAddress, tradesOf, type TapeCodes } from "@/lib/hub/tape";
import { NO_BOOK, doneOf, lineOf, nextEvents, nextFulls, nextLooks, storyOf, thin, upToDate, wholeStory, withRead, type Full, type Kept, type Look } from "@/lib/hub/walletBook";
import { readAccounts, readWallet } from "../../terminal/_components/wallet";

// What the member's wallets hold now, held before and traded (Dec 28 and 29, 2026), read by their own browser from
// Bittensor's public nodes: the addresses go nowhere else. The past never changes, so what was read once is kept in the
// browser, and a visit reads only what is new.
const NOW_KEY = "swarm-bags-now";
const BOOK_KEY = "swarm-bags-book";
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
    const mark = (a: { signed: number; free: number }) => `${a.signed} ${a.free}`;
    let turn = 0;
    const read = (ws: readonly string[]) => {
      for (const w of ws)
        readWallet(w).then(
          (got) => {
            seen.set(w, mark(got));
            const r = short({ t: Date.now(), x: got.signed, f: got.free, h: holdingsOf(got.free, got.stakes) });
            const now = new Map(heldNow().now).set(w, r);
            keep(NOW_KEY, Object.fromEntries(names.flatMap((x) => (now.has(x) ? [[x, [now.get(x)]]] : []))));
            say({ now, failed: false });
          },
          () => say({ failed: true }),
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

type Answer = { id: number; result?: unknown; error?: unknown };
async function ask(calls: readonly (readonly [method: string, params: readonly unknown[]])[]): Promise<unknown[]> {
  const res = await fetch(ARCHIVE_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: `[${calls.map(([m, p], i) => rpcBody(i, m, [...p])).join(",")}]`, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`past: HTTP ${res.status}`);
  const all = (await res.json()) as Answer[];
  return calls.map((_, i) => {
    const a = all.find((x) => x.id === i);
    if (!a || a.error) throw new Error("past: no answer");
    return a.result ?? null;
  });
}
const timeOf = (raw: unknown): number => Number(uintLE(raw as string) ?? 0);

/** The chain's last block and its time: every other block's number follows from it. */
async function head(): Promise<{ block: number; t: number }> {
  const [h, t] = await ask([["chain_getHeader", []], ["state_getStorage", [KEY.now]]]);
  return { block: parseInt((h as { number: string }).number, 16), t: timeOf(t) };
}
const parts = <T,>(l: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n));
/** The blocks asked about on this visit: a trade is read where it was found, and that trip to the node was half the wait. */
const hashes = new Map<number, string>();
const hashesOf = async (blocks: readonly number[]): Promise<string[]> => {
  const miss = [...new Set(blocks)].filter((b) => !hashes.has(b));
  if (miss.length) {
    const [all] = await ask([["chain_getBlockHash", [miss]]]);
    if (!Array.isArray(all) || all.length !== miss.length || all.some((h) => typeof h !== "string")) throw new Error("past: no blocks");
    if (hashes.size > 20_000) hashes.clear();
    miss.forEach((b, i) => hashes.set(b, (all as string[])[i]));
  }
  return blocks.map((b) => hashes.get(b)!);
};
/** So many questions for the node in one POST, and so many of those at a time. What it would not answer is left out; nothing at all is a failure. */
async function each<T, R>(jobs: readonly T[], per: number, read: (part: T[]) => Promise<R[]>): Promise<R[]> {
  const got = await Promise.allSettled(parts(jobs, per).map(read));
  const good = got.flatMap((g) => (g.status === "fulfilled" ? g.value : []));
  if (jobs.length && !good.length) throw new Error("past: no answer");
  return good;
}
/** How often the wallet had signed and its free TAO at some blocks. */
async function readLooks(w: string, blocks: readonly number[]): Promise<Look[]> {
  const key = accountKey(bytesOf(w)!);
  const ids = await hashesOf(blocks);
  return each(blocks.map((b, i) => [b, ids[i]] as const), 8, async (part) => (await ask(part.map(([, h]) => ["state_getStorage", [key, h]] as const))).map((a, i): Look => [part[i][0], signedOf(a), freeTao(a)]));
}
/** Everything the wallets held at some blocks. */
async function readFulls(jobs: readonly { w: string; b: number }[]): Promise<{ w: string; r: Full }[]> {
  const blocks = [...new Set(jobs.map((j) => j.b))];
  const ids = await hashesOf(blocks);
  return each(jobs, 4, async (part) => {
    const got = await ask(part.flatMap(({ w, b }) => {
      const h = ids[blocks.indexOf(b)];
      return [["state_getStorage", [KEY.now, h]] as const, ...walletAsks(bytesOf(w)!).map(([m, p]) => [m, [...p, h]] as const)];
    }));
    return part.map(({ w, b }, i) => {
      const [t, acc, st] = got.slice(i * 3, i * 3 + 3);
      return { w, r: short({ b, t: timeOf(t), x: signedOf(acc), f: freeTao(acc), h: holdingsOf(freeTao(acc), stakesOf(st)) }) };
    });
  });
}
/** The TAO each of the wallet's trades in a block was for, by subnet, from the block's own events. */
async function readSaid(w: string, b: number, codes: TapeCodes): Promise<Holding[]> {
  const [h] = await hashesOf([b]);
  const [raw] = await ask([["state_getStorage", [EVENTS_KEY, h]]]);
  const mine = rawOfAddress(w);
  const by = new Map<number, number>();
  for (const t of raw ? tradesOf(bytesOfHex(String(raw)), codes, b, 0) : []) if (t.w === mine) by.set(t.n, (by.get(t.n) ?? 0) + (t.buy ? t.tao : -t.tao));
  return [...by];
}

/** Any wallet now, and as it was so many days ago (null: that day was not read): the wallet window's (whales/_components/useLook.ts). */
export async function readNow(w: string): Promise<Reading> {
  const got = await readWallet(w);
  return { t: Date.now(), x: got.signed, h: holdingsOf(got.free, got.stakes) };
}
export async function readWas(w: string, days: readonly number[]): Promise<(Reading | null)[]> {
  const at = await head();
  const blocks = days.map((d) => Math.max(1, Math.round(at.block - (d * 86_400_000) / BLOCK_MS)));
  const got = await readFulls(blocks.map((b) => ({ w, b })));
  return blocks.map((b) => got.find((x) => x.r.b === b)?.r ?? null);
}

// ---------- before: the wallets' own books (lib/hub/walletBook.ts)

const DAY_MS = 86_400_000;
/** The first day a subnet's token could be held: Feb 13, 2025. */
const FIRST_MS = Date.UTC(2025, 1, 13);
/** After the range on the screen, how much further back it goes while a coin it holds has no entry yet. */
const DEEPER = [90, 365, 99_999] as const;
/** Blocks looked at in one go, in POSTs of 8; and those everything is read at, in POSTs of 4. */
const LOOKS = 96;
const FULLS = 24;
/** The node says no when it was asked too much: it is left alone for a while, and after the last of these until the next look at the wallet. */
const REST_MS = [2_000, 8_000, 15_000, 20_000] as const;
/** The archive node can be a block or two behind the one the wallet was read from. */
const LAG_MS = 12_000;

type Book = Kept & { /** How far back all of it was read, days. */ reach: number };
const isBook = (x: unknown): x is Book => typeof x === "object" && x !== null && Number.isFinite((x as Book).reach) && Array.isArray((x as Book).looks) && (x as Book).looks.every(isLook) && Array.isArray((x as Book).fulls) && (x as Book).fulls.every(isFull);
type Told = { books: ReadonlyMap<string, Book>; /** The part that is done of what is being read for the screen, by wallet and range. */ part: ReadonlyMap<string, number>; /** Older trades are still being looked for. */ deeper: boolean; failed: boolean };
const UNTOLD: Told = { books: new Map(), part: new Map(), deeper: false, failed: false };
let told: Told | null = null;
/** What has been read so far, shown once a range is whole: half of it would be a wrong number. */
const reading = new Map<string, Book>();
const listening = new Set<() => void>();
const toldNow = (): Told => {
  if (told) return told;
  const books = new Map(kept(BOOK_KEY, isBook));
  for (const [w, k] of books) reading.set(w, k);
  try {
    // the readings of before Dec 29, 2026, that had no blocks
    localStorage.removeItem("swarm-bags-past");
  } catch {}
  return (told = { ...UNTOLD, books });
};
const tell = (next: Partial<Told>) => {
  told = { ...toldNow(), ...next };
  for (const l of listening) l();
};
const listen = (l: () => void) => {
  listening.add(l);
  return () => void listening.delete(l);
};

type Want = { wallets: readonly string[]; days: number; px: (n: number) => number; codes: () => TapeCodes };
const wants = new Map<string, Want>();
let at: { block: number; t: number; got: number } | null = null;
/** When a wallet was last read at the archive's newest block. */
const fresh = new Map<string, number>();
const blockOf = (days: number): number => Math.max(1, Math.round(at!.block - Math.min(days * DAY_MS, at!.t - FIRST_MS) / BLOCK_MS));

/** Older trades the node would not give: not asked for again on this visit. */
const stuck = new Set<string>();
type Job = { run: () => Promise<void>; /** For entries older than the screen's range: what to give up when the node won't. */ deep?: string };
/** The next thing to read, the screen's range first; null: nothing is missing. */
function next(): Job | null {
  // the longest range first: it has the others in it
  const all = [...wants.values()].sort((a, b) => b.days - a.days);
  for (const deep of [false, true])
    for (const want of all)
      for (const w of want.wallets) {
        const now = heldNow().now.get(w);
        if (!now) continue;
        const k = reading.get(w) ?? { ...NO_BOOK, reach: 0 };
        const put = (add: Kept, more: Partial<Book> = {}) => void reading.set(w, { ...k, ...add, ...more });
        if (!upToDate(k, now, want.px) && Date.now() - (fresh.get(w) ?? 0) > LAG_MS)
          return {
            run: async () => {
              at = { ...(await head()), got: Date.now() };
              const [{ r }] = await readFulls([{ w, b: at.block }]);
              fresh.set(w, Date.now());
              put(withRead(k, [], [r]));
            },
          };
        if (!k.fulls.length) continue;
        if (!at || Date.now() - at.got > 600_000)
          return {
            run: async () => {
              at = { ...(await head()), got: Date.now() };
            },
          };
        // tokens another of the member's wallets sent somewhere may have come here
        const others = want.wallets.filter((x) => x !== w && reading.has(x)).flatMap((x) => storyOf([reading.get(x)!], 0, want.px).flows.filter((f) => f.n !== 0 && f.tokens < 0).map((f) => f.b));
        let before: number | null = null;
        for (const days of deep ? [want.days, ...DEEPER.filter((d) => d > want.days)] : [want.days]) {
          const from = blockOf(days);
          if (before !== null && (wholeStory(k, before, want.px) || stuck.has(`${w} ${days}`))) break;
          before = from;
          const looks = nextLooks(lineOf(k), from, LOOKS);
          const fulls = looks.length ? [] : nextFulls(k, from, want.px, others).slice(0, FULLS);
          const said = looks.length || fulls.length ? [] : nextEvents(k, from, want.px).slice(0, 4);
          const newest = k.fulls[k.fulls.length - 1].b;
          if (looks.length || fulls.length || said.length)
            return { deep: deep ? `${w} ${days}` : undefined, run: async () => {
              if (!deep) {
                // a bar only ever fills
                const { part } = toldNow();
                const key = `${w} ${days}`;
                tell({ part: new Map(part).set(key, Math.max(part.get(key) ?? 0, doneOf(k, from, want.px))) });
              } else if (!toldNow().deeper) tell({ deeper: true });
              if (looks.length) put(withRead(k, await readLooks(w, looks.filter((b) => b <= newest)), []));
              else if (fulls.length) put(withRead(k, [], (await readFulls(fulls.map((b) => ({ w, b })))).map((x) => x.r)));
              else {
                const got = await Promise.all(said.map((b) => readSaid(w, b, want.codes())));
                put({ looks: k.looks, fulls: k.fulls.map((r) => (said.includes(r.b) ? { ...r, s: got[said.indexOf(r.b)] } : r)) });
              }
            } };
          const shown = toldNow().books.get(w);
          if (k.reach < days || shown?.fulls !== k.fulls) {
            const done = { ...k, reach: Math.max(k.reach, days) };
            reading.set(w, done);
            const books = new Map(toldNow().books).set(w, done);
            const names = new Set([...wants.values()].flatMap((x) => x.wallets));
            keep(BOOK_KEY, Object.fromEntries([...books].filter(([x]) => names.has(x)).map(([x, b]) => [x, { ...thin(b), reach: b.reach }])));
            return { run: async () => tell({ books, failed: false }) };
          }
        }
      }
  return null;
}

let digging = false;
/** Reads until nothing is missing, one question after the other; a hidden page stops. */
async function dig(): Promise<void> {
  if (digging) return;
  digging = true;
  let missed = 0;
  try {
    toldNow();
    while (document.visibilityState === "visible") {
      const job = next();
      if (!job) break;
      try {
        await job.run();
        missed = 0;
      } catch {
        if (missed >= REST_MS.length) {
          if (!job.deep) {
            tell({ failed: true });
            break;
          }
          stuck.add(job.deep);
          missed = 0;
          continue;
        }
        await new Promise((r) => setTimeout(r, REST_MS[missed++]));
      }
    }
  } finally {
    digging = false;
    if (toldNow().deeper) tell({ deeper: false });
  }
}

export type Past = Pick<Told, "books" | "deeper" | "failed"> & { /** Still reading what the screen shows: the part that is done, 0 to 1. */ busy: number | null };
/** What is known of the wallets' past in this browser, without asking for more. */
export const useBooks = (): ReadonlyMap<string, Kept> => useSyncExternalStore(listen, toldNow, () => UNTOLD).books;
/** Everything the wallets held and did over so many days, and after that until every coin's entry is known. `px`: each token's price in TAO, to know a big change from a small one. */
export function usePast(wallets: readonly string[], now: ReadonlyMap<string, Reading>, days: number, px: (n: number) => number, codes: TapeCodes): Past {
  const { books, part, deeper, failed } = useSyncExternalStore(listen, toldNow, () => UNTOLD);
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
    void dig();
    // one more look when the archive had not come as far as the wallet's own reading
    const t = setTimeout(() => void dig(), LAG_MS + 1_000);
    return () => clearTimeout(t);
  }, [now]);
  const left = failed ? [] : wallets.filter((w) => (books.get(w)?.reach ?? 0) < days);
  return { books, deeper, failed, busy: left.length ? (wallets.length - left.length + left.reduce((s, w) => s + (part.get(`${w} ${days}`) ?? 0), 0)) / wallets.length : null };
}


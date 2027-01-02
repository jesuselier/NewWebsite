"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ARCHIVE_HTTP, BURNS_HTTP, KEY, rpcBody, subnetKey, u16le, uintLE } from "@/lib/hub/burnsLive";
import { taoBarsUrl } from "@/lib/hub/deskAsk";
import { fineBack, needs, NONE_HAD, PRICE_CALL, ratesOf, taoOfRao, VOLUME, type Had, type Head, type Need, type Read } from "@/lib/hub/fineCandles";
import { HALF } from "@/lib/hub/halfHours";
import type { LiveData } from "@/lib/hub/live";
import { MINUTE, startOf } from "@/lib/hub/subnetCandles";
import { unpackBars } from "@/lib/hub/pastChart";
import { joinBars, type Bar } from "@/lib/hub/taoPrice";
import { whileSeen } from "../../_member/whileSeen";
import { readLive, subscribeLive } from "../../hub/_components/liveStore";

// The blocks behind a chart of minutes or half hours (Dec 30, 2026; lib/hub/fineCandles.ts says which and why), read by
// the member's own browser from Bittensor's public nodes, only while such a chart is open and in sight. The light node
// knows the last 256 blocks and answers for 45 minutes of them in about a second; older minutes and half hours are ours
// (lib/hub/minutes.ts, halfHours.ts), and the archive node, which knows every block, is asked for what is missing in them. New blocks come with the prices the page hears anyway.

/** The light node is asked for blocks no older than this. */
const KNOWN = 236;
/** Calls in one request, and requests at once. */
const LIGHT = { url: BURNS_HTTP, calls: 48, lanes: 5 };
const ARCHIVE = { url: ARCHIVE_HTTP, calls: 28, lanes: 4 };
/** Blocks read before the screen is told again. */
const ROUND = 96;
/** A block without an answer is asked for so many times, with a new block in between: a node may not have heard of it yet. */
const TRIES = 5;
/** A price heard this long ago still says which block is the newest. */
const FRESH = 60_000;
const MOST_KEPT = 8;

type Answer = { id: number; result?: unknown; error?: { code?: number } };
const NO_ROOM = new Set([-32004, -32005]);
type Call = readonly [method: string, params: unknown[]];
async function post(url: string, calls: readonly Call[]): Promise<unknown[]> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: `[${calls.map(([m, p], i) => rpcBody(i, m, p)).join(",")}]`, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`blocks: HTTP ${res.status}`);
  const all = (await res.json()) as Answer[];
  // no room (-32005), or no more for this reader now (-32004): it says nothing about the block, and counted as "no price here"
  // it was never asked for again
  if (all.some((x) => NO_ROOM.has(x.error?.code ?? 0))) throw new Error("blocks: no room");
  return calls.map((_, i) => {
    const a = all.find((x) => x.id === i);
    return a && !a.error ? a.result : null;
  });
}

/** What is known of one subnet's blocks, for one length of candle. `whole`: read back to where it was asked to. */
export type Fine = { reads: ReadonlyMap<number, Read>; whole: boolean; failed: boolean };
const NOTHING: Fine = { reads: new Map(), whole: false, failed: false };
type Line = {
  n: number;
  step: number;
  /** It opens with so much, and no block is from before `first`. */
  span: number;
  first: number;
  /** Read back to here. */
  from: number;
  /** What the server has read itself. */
  had: Had;
  reads: Map<number, Read>;
  tries: Map<number, number>;
  by: number;
  busy: boolean;
  again: number;
  waits: number;
  snap: Fine;
};
const lines = new Map<string, Line>();
const hearing = new Set<() => void>();
const say = (l: Line, more: Partial<Fine> = {}) => {
  l.snap = { ...l.snap, reads: new Map(l.reads), ...more };
  for (const f of hearing) f();
};

let heard: (Head & { at: number }) | null = null;
/** The newest block: the one the page heard last, or the node's own word. */
async function headNow(): Promise<Head> {
  if (heard && Date.now() - heard.at < FRESH) return heard;
  const [head, now] = await post(BURNS_HTTP, [["chain_getHeader", []], ["state_getStorage", [KEY.now]]]);
  const [b, t] = [Number((head as { number?: string } | null)?.number), Number(uintLE(now as string | null) ?? NaN)];
  if (!(b > 0) || !(t > 0)) throw new Error("blocks: no newest block");
  return { b, t };
}

async function readPart(l: Line, url: string, part: readonly Need[]): Promise<void> {
  const [names] = await post(url, [["chain_getBlockHash", [part.map((x) => x.b)]]]);
  if (!Array.isArray(names)) throw new Error("blocks: no names");
  // one without a name is no block yet: asked about without it, the node would speak of its newest
  const known = part.flatMap((x, i) => (typeof names[i] === "string" ? [{ ...x, name: names[i] as string }] : []));
  const keys = [KEY.now, subnetKey(VOLUME, l.n)];
  const got = !known.length ? [] : await post(url, known.flatMap(({ v, name }): Call[] => {
    const price: Call = ["state_call", [PRICE_CALL, `0x${u16le(l.n)}`, name]];
    return v ? [price, ["state_queryStorageAt", [keys, name]]] : [price];
  }));
  for (const { b } of part) l.tries.set(b, (l.tries.get(b) ?? 0) + 1);
  let at = 0;
  for (const { b, t, v } of known) {
    const p = taoOfRao(uintLE(got[at++] as string | null));
    const set = v ? new Map((got[at++] as { changes: [string, string | null][] }[] | null)?.[0]?.changes) : null;
    const made = Number(uintLE(set?.get(keys[0])) ?? NaN);
    const was = l.reads.get(b);
    const read: Read = { t: made > 0 ? made : (was?.t ?? t), p: p || (was?.p ?? null), v: made > 0 ? (taoOfRao(uintLE(set!.get(keys[1]))) ?? 0) : (was?.v ?? null) };
    if (read.p !== null || read.v !== null) l.reads.set(b, read);
  }
}

async function readAll(l: Line, head: Head, all: readonly Need[]): Promise<void> {
  const jobs = [LIGHT, ARCHIVE].flatMap(({ url, calls, lanes }) => {
    const mine = all.filter((x) => x.b > head.b - KNOWN === (url === BURNS_HTTP));
    const parts: Need[][] = [];
    let room = 0;
    for (const x of mine) {
      const by = x.v ? 2 : 1;
      if (room < by) {
        parts.push([]);
        room = calls;
      }
      parts.at(-1)!.push(x);
      room -= by;
    }
    let next = 0;
    return Array.from({ length: Math.min(lanes, parts.length) }, async () => {
      while (next < parts.length) {
        const part = parts[next++];
        await readPart(l, url, part).catch((e: unknown) => (url === BURNS_HTTP ? readPart(l, ARCHIVE_HTTP, part) : Promise.reject(e)));
        // the older ones take seconds: each lot stands on the chart as it comes
        if (url === ARCHIVE_HTTP) say(l);
      }
    });
  });
  const done = await Promise.allSettled(jobs);
  const no = done.find((x) => x.status === "rejected");
  if (no) throw no.reason;
}

async function run(l: Line): Promise<void> {
  if (l.busy || !l.by || document.visibilityState !== "visible" || Date.now() < l.again) return;
  l.busy = true;
  try {
    const head = await headNow();
    // no further back than the chart itself goes: one left open for days does not read all of them
    l.from = Math.max(Math.min(l.from, Math.max(l.first, startOf(head.t, l.step) - l.span)), startOf(head.t, l.step) - fineBack(l.step));
    const asked = new Set<number>();
    for (;;) {
      const left = needs(l.reads, head, l.step, l.from, l.had).filter((x) => !asked.has(x.b) && (l.tries.get(x.b) ?? 0) < TRIES).slice(0, ROUND);
      if (!left.length || !l.by) break;
      for (const x of left) asked.add(x.b);
      await readAll(l, head, left);
      say(l, { failed: false });
    }
    l.waits = 0;
    if (l.by && !l.snap.whole) say(l, { whole: true });
  } catch {
    // busy, or refused: longer each time
    l.again = Date.now() + Math.min(60_000, 5_000 * 2 ** l.waits++);
    say(l, { failed: true });
    setTimeout(() => void run(l), l.again - Date.now() + 50);
  } finally {
    l.busy = false;
  }
}

/** Every new block's prices go in as they are heard, and the minute that ended is counted. */
function hear(): void {
  const bt = (readLive()?.data as LiveData | undefined)?.bt;
  if (!bt || bt.block === heard?.b) return;
  heard = { b: bt.block, t: bt.t, at: Date.now() };
  for (const l of lines.values()) {
    if (!l.by) continue;
    const p = bt.prices.get(l.n);
    if (p && !l.reads.has(bt.block)) {
      l.reads.set(bt.block, { t: bt.t, p, v: null });
      say(l);
    }
    void run(l);
  }
}
let stop: (() => void) | null = null;

function follow(key: string, span: number, first: number, had: Had): () => void {
  const [n, step] = key.split(" ").map(Number);
  let l = lines.get(key);
  if (!l) {
    lines.set(key, (l = { n, step, span, first, from: Infinity, had, reads: new Map(), tries: new Map(), by: 0, busy: false, again: 0, waits: 0, snap: NOTHING }));
    for (const [k, x] of lines) if (lines.size > MOST_KEPT && !x.by && k !== key) lines.delete(k);
  }
  const mine = l;
  mine.had = had;
  mine.by++;
  stop ??= subscribeLive(hear);
  // what the page heard a moment ago is the newest block already
  const bt = (readLive()?.data as LiveData | undefined)?.bt;
  if (bt && Math.abs(Date.now() - bt.t) < FRESH) hear();
  void run(mine);
  return () => {
    mine.by--;
    if ([...lines.values()].some((x) => x.by)) return;
    stop?.();
    stop = null;
  };
}

const listen = (f: () => void) => {
  hearing.add(f);
  return () => void hearing.delete(f);
};
/** What is known of one subnet's blocks already, without asking. */
export const fineOf = (n: number, step: number): Fine => lines.get(`${n} ${step}`)?.snap ?? NOTHING;
/**
 * One subnet's blocks for candles of `step` ms (0: none are wanted), the newest `span` of them and none from before
 * `first`; more come with reachBack. `had`: what the server has read itself.
 */
export function useFine(n: number, step: number, span: number, first: number, had: Had = NONE_HAD): Fine {
  // where it starts is asked once
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => (step ? follow(`${n} ${step}`, span, first, had) : undefined), [n, step]);
  return useSyncExternalStore(listen, () => fineOf(n, step), () => NOTHING);
}
/** What the server has read itself came in the meantime: the browser does not ask for it. */
export function weHave(n: number, step: number, had: Had): void {
  const l = lines.get(`${n} ${step}`);
  if (l) l.had = had;
}
/** Further back: a member drags there, or is about to. */
export function reachBack(n: number, step: number, from: number, had: Had): void {
  const l = lines.get(`${n} ${step}`);
  if (!l) return;
  l.had = had;
  if (from >= l.from) return;
  l.from = from;
  say(l, { whole: false });
  void run(l);
}

// ---------- TAO's own minutes and half hours: Hyperliquid's candles, through our server (a member's browser asks no one new)

type Frame = "1m" | "1m-old" | "30m" | "30m-old";
/** A minute that ended is in the answer after it. */
const SOON = 40_000;
const kept = new Map<Frame, { at: number; read: Promise<readonly Bar[]> }>();
function barsOf(frame: Frame): Promise<readonly Bar[]> {
  const was = kept.get(frame);
  if (was && Date.now() - was.at < (frame === "1m" ? SOON - 5_000 : frame === "30m-old" ? Infinity : 10 * MINUTE)) return was.read;
  const read = fetch(taoBarsUrl(frame)).then((r) => (r.ok ? (r.json() as Promise<readonly Bar[] | { t0: number; c: string }>).then((x) => ("c" in x ? unpackBars(x, frame === "1m-old" ? MINUTE : HALF) : x)) : Promise.reject(new Error(String(r.status)))));
  kept.set(frame, { at: Date.now(), read });
  read.catch(() => kept.delete(frame));
  return read;
}
/** `bars`: TAO's candles of one length. `rates`: what one TAO cost at any time in them, to the minute where that is known. */
type TaoBars = { bars: readonly Bar[]; rates: readonly (readonly [t: number, usd: number])[] };
/** The older candles, and the newest two hours from their minutes. */
function joined(now: readonly Bar[], old: readonly Bar[], step: number): TaoBars {
  const begins = now[0]?.[0] ?? Infinity;
  const whole = startOf(begins - 1, step) + step;
  const fresh = step > MINUTE ? joinBars(now.filter((b) => b[0] >= whole), step, 0).map(([t, o, h, l, c]): Bar => [t, o, h, l, c]) : now;
  return { bars: [...old.filter((b) => !fresh.length || b[0] < fresh[0][0]), ...fresh], rates: [...ratesOf(old.filter((b) => b[0] + step <= begins), step), ...ratesOf(now, MINUTE)] };
}
const NO_BARS: { sets: ReadonlyMap<number, TaoBars>; failed: boolean } = { sets: new Map(), failed: false };
/**
 * TAO's candles by their length, for its own chart and for a subnet's prices in dollars: those of `step` ms are asked for
 * (0: none), and ones that came before stay. Of minutes the last two hours are there first, and two days a moment later:
 * they came with the first drag until Jan 1, 2027, which then had to wait for them.
 */
export function useTaoBars(step: number): typeof NO_BARS {
  const [got, setGot] = useState(NO_BARS);
  useEffect(() => {
    if (!step) return;
    let on = true;
    const ask = () => {
      const short = barsOf("1m");
      const put = (now: readonly Bar[], old: readonly Bar[], first: boolean) => on && setGot((was) => (first && was.sets.has(step) ? was : { sets: new Map(was.sets).set(step, joined(now, old, step)), failed: false }));
      if (step === MINUTE) short.then((now) => put(now, [], true), () => undefined);
      Promise.all([short, barsOf(step === MINUTE ? "1m-old" : "30m")]).then(
        ([now, old]) => put(now, old, false),
        () => {
          if (!on) return;
          setGot((was) => ({ ...was, failed: true }));
          clearTimeout(again);
          again = window.setTimeout(() => document.visibilityState === "visible" && ask(), 8_000);
        },
      );
    };
    let again = 0;
    const stop = whileSeen(ask, SOON);
    return () => {
      on = false;
      stop();
      clearTimeout(again);
    };
  }, [step]);
  return got;
}
/** TAO's half hours of the last 90 days, once they are wanted (null: not there yet). They come once: the newest two weeks are in the others. */
export function useOldBars(on: boolean): readonly Bar[] | null {
  const [got, setGot] = useState<readonly Bar[] | null>(null);
  useEffect(() => {
    if (!on || got) return;
    let here = true;
    let again = 0;
    const ask = () => void barsOf("30m-old").then((x) => here && setGot(x), () => here && (again = window.setTimeout(ask, 8_000)));
    ask();
    return () => {
      here = false;
      clearTimeout(again);
    };
  }, [on, got]);
  return got;
}

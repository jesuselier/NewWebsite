"use client";

import { useCallback, useSyncExternalStore } from "react";
import { KEY, QUIET_MS, liveNode, rpcBody, storageOfMessage, uintLE } from "@/lib/hub/burnsLive";
import { PRICES_CALL, chainPart } from "@/lib/hub/live";
import { EVENTS_KEY, bytesOfHex, locksIn, mergeTrades, timeIn, tradesOf, type Locked, type TapeCodes, type TapeStart, type Trade } from "@/lib/hub/tape";
import { bringLive } from "../../hub/_components/livePoll";

// The page's one line to the chain (Dec 28, 2026), shared by everything on it that shows trades: the member's own browser
// follows the chain's events block by block at the public node, as the burns page does (burnsStore.ts), and asks our server
// once for the last BACK blocks' trades so the list does not start empty. A hidden tab closes the line; visible again it
// reopens, and what it missed is asked for.
//
// Every subnet's price comes over the same line, for the block just heard (Dec 29, 2026; Jesus: "update more
// consistently"): about a second after the block, with its trades. Our own endpoint has the prices of the newest finalized
// block through two copies: 34 to 55 s old when measured, in steps of 10 to 25 s, some blocks never. Its answers still
// fill in whenever this line is down: the store keeps the newer block (lib/hub/live.ts mergeLive).
//
// A block's events are 35 to 50 KB and its number, time and prices 3 KB, so a page that shows no trades does not ask for
// the events: followBlocks() is the line without them, useTape() with them.

const BACK = 30;
const KEEP = 1_500;
const OPEN_WAIT_MS = 6_000;
const RETRY_MS = [3_000, 10_000, 30_000, 60_000] as const;

/** A lock as its block came; the page has the ones before (WhaleView.locks). */
export type HeardLock = Locked & { block: number; ts: number };
export type Tape = { trades: readonly Trade[]; locks: readonly HeardLock[]; /** The newest block; null while the chain is not heard. */ block: number | null; /** When that block was, ms. */ at: number | null; /** When the list begins, ms. */ since: number | null; on: boolean; /** The blocks before the first one heard are in, or did not come. */ ready: boolean };
const EMPTY: Tape = { trades: [], locks: [], block: null, at: null, since: null, on: false, ready: false };
let tape: Tape = EMPTY;
let codes: TapeCodes | null = null;
const listeners = new Set<() => void>();
/** How many want the blocks and their prices only. */
let follows = 0;
const wanted = () => listeners.size > 0 || follows > 0;
const put = (next: Partial<Tape>) => {
  tape = { ...tape, ...next };
  for (const l of listeners) l();
};

let ws: WebSocket | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let quiet: ReturnType<typeof setTimeout> | undefined;
let tries = 0;
/** This line brings the events too. */
let events = false;
let ids = 0;
/** The block whose prices were asked for last. */
let asked: { id: number; hash: string; block: number; ts: number } | null = null;
let asking = false;
/** The next try for blocks our server did not hand over, and how many failed in a row. */
let later: ReturnType<typeof setTimeout> | undefined;
let missed = 0;
/** The newest block heard before the line was last down. */
let left: number | null = null;
const seen = new Set<number>();
const visible = () => document.visibilityState === "visible";

/** When a list begins that has lost its oldest trades to KEEP: with the oldest it still has, so what it adds up is never said to be over a longer time. */
const from = (trades: readonly Trade[], since: number): number => (trades.length < KEEP ? since : Math.max(since, trades[trades.length - 1].ts));

function take(raw: string | null | undefined, block: number, ts: number): void {
  let found: Trade[] | null = null;
  let locks = tape.locks;
  if (codes && raw) {
    seen.add(block);
    try {
      const bytes = bytesOfHex(raw);
      found = tradesOf(bytes, codes, block, ts);
      const made = locksIn(bytes, codes);
      if (made.length) locks = [...made.map((x) => ({ ...x, block, ts })), ...locks.filter((x) => x.block !== block)].slice(0, 50);
    } catch {
      // not a list of events: the block counts, its trades do not
    }
  }
  const newest = block >= (tape.block ?? 0) ? { block, at: ts } : {};
  if (!found) return put({ on: true, ...newest });
  const trades = mergeTrades(tape.trades, found, block, KEEP);
  put({ on: true, ...newest, trades, locks, since: from(trades, Math.min(tape.since ?? ts, ts)) });
}

/** The blocks before the first one heard, and any missed since: their trades, from our server (api/hub/tape). */
async function fill(): Promise<void> {
  if (asking) return;
  asking = true;
  clearTimeout(later);
  let came = false;
  try {
    const res = await fetch("/swarm/api/hub/tape", { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return;
    const got = (await res.json()) as TapeStart;
    const when = (block: number) => timeIn(got, block);
    const start = got.block - BACK + 1;
    // away for longer than the answer goes back: the list begins again, with no hole in it
    const hole = left !== null && left < start - 1;
    left = null;
    let trades = hole ? tape.trades.filter((t) => t.block >= start) : tape.trades;
    for (let block = start; block <= got.block; block++) {
      if (seen.has(block)) continue;
      seen.add(block);
      trades = mergeTrades(trades, got.trades.filter((t) => t.block === block).map((t) => ({ ...t, ts: when(block) })), block, KEEP);
    }
    came = true;
    put({ trades, ...(got.block > (tape.block ?? 0) ? { block: got.block, at: got.at } : {}), since: from(trades, hole ? when(start) : Math.min(tape.since ?? Infinity, when(start))) });
  } catch {
    // the tape starts with what comes next
  } finally {
    asking = false;
    if (!tape.ready) put({ ready: true });
    // the blocks go on without it, so nothing else would ask for what is missing: longer each time
    missed = came ? 0 : missed + 1;
    if (!came && ws && listeners.size) later = setTimeout(() => void fill(), Math.min(60_000, 2_500 * 2 ** missed));
  }
}

function drop(): void {
  clearTimeout(later);
  clearTimeout(timer);
  clearTimeout(quiet);
  const s = ws;
  ws = null;
  if (events) left ??= tape.block;
  events = false;
  asked = null;
  if (!s) return;
  s.onopen = s.onmessage = s.onclose = null;
  try {
    s.close();
  } catch {}
}
function again(): void {
  drop();
  if (tape.on) put({ on: false });
  if (wanted() && visible()) timer = setTimeout(open, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
}
const send = (method: string, params: unknown[]): number => {
  ws?.send(rpcBody(++ids, method, params));
  return ids;
};
/** The blocks, with their events once something on the page shows trades. */
function subscribe(): void {
  if (events || ws?.readyState !== WebSocket.OPEN) return;
  events = listeners.size > 0;
  send("state_subscribeStorage", [events ? [KEY.number, KEY.now, EVENTS_KEY] : [KEY.number, KEY.now]]);
}
function hear(): void {
  clearTimeout(quiet);
  quiet = setTimeout(again, QUIET_MS);
}
function open(): void {
  drop();
  let s: WebSocket;
  try {
    s = new WebSocket(liveNode(tries));
  } catch {
    again();
    return;
  }
  ws = s;
  if (listeners.size) void fill();
  timer = setTimeout(again, OPEN_WAIT_MS);
  s.onopen = () => {
    clearTimeout(timer);
    hear();
    subscribe();
  };
  s.onmessage = (e: MessageEvent) => {
    let msg: unknown;
    try {
      msg = JSON.parse(String(e.data));
    } catch {
      return;
    }
    const set = storageOfMessage(msg);
    if (!set) {
      const { id, result } = (msg ?? {}) as { id?: unknown; result?: unknown };
      const bt = asked && id === asked.id ? chainPart(result, asked.block, asked.ts) : null;
      if (bt) bringLive({ hl: null, bt });
      return;
    }
    const of = (key: string) => set.changes.find((c) => c[0] === key)?.[1] ?? null;
    const block = Number(uintLE(of(KEY.number)) ?? 0);
    if (!(block > 0)) return;
    tries = 0;
    const ts = Number(uintLE(of(KEY.now)) ?? Date.now());
    hear();
    if (asked?.hash !== set.block) asked = { id: send("state_call", [PRICES_CALL, "0x", set.block]), hash: set.block, block, ts };
    take(of(EVENTS_KEY), block, ts);
  };
  s.onclose = again;
}
const onVisible = () => {
  if (visible()) open();
  else {
    drop();
    if (tape.on) put({ on: false });
  }
};
/** Back on a network: at once, not when the next try is due. */
const onOnline = () => {
  if (visible()) open();
};

function begin(): void {
  document.addEventListener("visibilitychange", onVisible);
  addEventListener("online", onOnline);
  if (visible()) open();
}
function end(): void {
  if (wanted()) return;
  document.removeEventListener("visibilitychange", onVisible);
  removeEventListener("online", onOnline);
  drop();
  tape = { ...tape, on: false };
}

function listen(l: () => void): () => void {
  const first = !wanted();
  listeners.add(l);
  if (first) begin();
  else if (!events && ws) {
    // the line is there without the events
    void fill();
    subscribe();
  }
  return () => {
    listeners.delete(l);
    end();
  };
}

/** Every subnet's price at each new block, into the live store, for as long as the page wants it; the way to stop. */
export function followBlocks(): () => void {
  const first = !wanted();
  follows++;
  if (first) begin();
  return () => {
    follows--;
    end();
  };
}

/** The live tape; `known`: the server's numbers for telling a trade from the chain's other events. */
export function useTape(known: TapeCodes): Tape {
  const { pallet, added, removed, locked } = known;
  const follow = useCallback((l: () => void) => {
    codes = { pallet, added, removed, locked };
    return listen(l);
  }, [pallet, added, removed, locked]);
  return useSyncExternalStore(follow, () => tape, () => EMPTY);
}

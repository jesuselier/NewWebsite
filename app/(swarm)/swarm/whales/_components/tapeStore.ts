"use client";

import { useCallback, useSyncExternalStore } from "react";
import { BURNS_WSS, KEY, rpcBody, storageOfMessage, uintLE } from "@/lib/hub/burnsLive";
import { EVENTS_KEY, bytesOfHex, mergeTrades, tradesOf, type TapeCodes, type Trade } from "@/lib/hub/tape";

// The live tape's one socket (Dec 28, 2026), shared by every panel on a page that shows trades: the member's own browser
// follows the chain's events block by block at the public node, as the burns page does (burnsStore.ts), and asks our server
// once for the last BACK blocks' trades so the list does not start empty. A hidden tab closes the socket; visible again it
// reopens, and what it missed is asked for.

const BACK = 30;
const KEEP = 400;
const OPEN_WAIT_MS = 6_000;
const RETRY_MS = [3_000, 10_000, 30_000, 60_000] as const;

export type Tape = { trades: readonly Trade[]; /** The newest block; null while the chain is not heard. */ block: number | null; /** When the list begins, ms. */ since: number | null; on: boolean; /** The blocks before the first one heard are in, or did not come. */ ready: boolean };
const EMPTY: Tape = { trades: [], block: null, since: null, on: false, ready: false };
let tape: Tape = EMPTY;
let codes: TapeCodes | null = null;
const listeners = new Set<() => void>();
const put = (next: Partial<Tape>) => {
  tape = { ...tape, ...next };
  for (const l of listeners) l();
};

let ws: WebSocket | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let tries = 0;
let asking = false;
const seen = new Set<number>();
const visible = () => document.visibilityState === "visible";

function take(raw: string | null | undefined, block: number, ts: number): void {
  if (!codes || !raw || !(block > 0)) return;
  seen.add(block);
  let found: Trade[] = [];
  try {
    found = tradesOf(bytesOfHex(raw), codes, block, ts);
  } catch {
    return;
  }
  put({ trades: mergeTrades(tape.trades, found, block, KEEP), block: Math.max(tape.block ?? 0, block), since: Math.min(tape.since ?? ts, ts) });
}

/** The blocks before the first one heard, and any missed since: their trades, from our server (api/hub/tape). */
async function fill(): Promise<void> {
  if (asking) return;
  asking = true;
  try {
    const res = await fetch("/swarm/api/hub/tape", { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return;
    const got = (await res.json()) as { block: number; at: number; trades: Omit<Trade, "ts">[] };
    const when = (block: number) => got.at - (got.block - block) * 12_000;
    let trades = tape.trades;
    for (let block = got.block - BACK + 1; block <= got.block; block++) {
      if (seen.has(block)) continue;
      seen.add(block);
      trades = mergeTrades(trades, got.trades.filter((t) => t.block === block).map((t) => ({ ...t, ts: when(block) })), block, KEEP);
    }
    put({ trades, block: Math.max(tape.block ?? 0, got.block), since: Math.min(tape.since ?? Infinity, when(got.block - BACK + 1)) });
  } catch {
    // the tape starts with what comes next
  } finally {
    asking = false;
    if (!tape.ready) put({ ready: true });
  }
}

function drop(): void {
  clearTimeout(timer);
  const s = ws;
  ws = null;
  if (!s) return;
  s.onopen = s.onmessage = s.onclose = null;
  try {
    s.close();
  } catch {}
}
function again(): void {
  drop();
  if (tape.on) put({ on: false });
  if (listeners.size && visible()) timer = setTimeout(open, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]);
}
function open(): void {
  drop();
  let s: WebSocket;
  try {
    s = new WebSocket(BURNS_WSS);
  } catch {
    again();
    return;
  }
  ws = s;
  void fill();
  timer = setTimeout(again, OPEN_WAIT_MS);
  s.onopen = () => {
    clearTimeout(timer);
    tries = 0;
    s.send(rpcBody(1, "state_subscribeStorage", [[KEY.number, KEY.now, EVENTS_KEY]]));
  };
  s.onmessage = (e: MessageEvent) => {
    let set: ReturnType<typeof storageOfMessage>;
    try {
      set = storageOfMessage(JSON.parse(String(e.data)));
    } catch {
      return;
    }
    if (!set) return;
    const of = (key: string) => set.changes.find((c) => c[0] === key)?.[1] ?? null;
    const block = Number(uintLE(of(KEY.number)) ?? 0);
    if (!(block > 0)) return;
    const ts = Number(uintLE(of(KEY.now)) ?? Date.now());
    if (!tape.on) put({ on: true });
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

function listen(l: () => void): () => void {
  listeners.add(l);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisible);
    if (visible()) open();
  }
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    document.removeEventListener("visibilitychange", onVisible);
    drop();
    tape = { ...tape, on: false };
  };
}

/** The live tape; `known`: the server's numbers for telling a trade from the chain's other events. */
export function useTape(known: TapeCodes): Tape {
  const { pallet, added, removed, swapped } = known;
  const follow = useCallback((l: () => void) => {
    codes = { pallet, added, removed, swapped };
    return listen(l);
  }, [pallet, added, removed, swapped]);
  return useSyncExternalStore(follow, () => tape, () => EMPTY);
}

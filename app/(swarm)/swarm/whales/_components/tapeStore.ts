"use client";

import { useCallback, useSyncExternalStore } from "react";
import { BURNS_HTTP, BURNS_WSS, KEY, rpcBody, storageOfMessage, uintLE } from "@/lib/hub/burnsLive";
import { EVENTS_KEY, bytesOfHex, mergeTrades, tradesOf, type TapeCodes, type Trade } from "@/lib/hub/tape";

// The live tape's one socket (Dec 28, 2026), shared by every panel on a page that shows trades: the member's own browser
// follows the chain's events block by block at the public node, as the burns page does (burnsStore.ts), and asks it once
// for the last BACK blocks so the list does not start empty. A hidden tab closes the socket; visible again it reopens,
// and the blocks it missed are asked for.

const BACK = 30;
const KEEP = 400;
const OPEN_WAIT_MS = 6_000;
const RETRY_MS = [3_000, 10_000, 30_000, 60_000] as const;

export type Tape = { trades: readonly Trade[]; /** The newest block; null while the chain is not heard. */ block: number | null; /** When the list begins, ms. */ since: number | null; on: boolean };
const EMPTY: Tape = { trades: [], block: null, since: null, on: false };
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

async function ask(calls: [string, unknown[]][]): Promise<unknown[]> {
  const res = await fetch(BURNS_HTTP, { method: "POST", headers: { "content-type": "application/json" }, body: `[${calls.map(([m, p], i) => rpcBody(i, m, p)).join(",")}]`, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`tape: HTTP ${res.status}`);
  const got = (await res.json()) as { id: number; result?: unknown }[];
  return calls.map((_, i) => got.find((x) => x.id === i)?.result ?? null);
}

/** The blocks before the first one heard, and any missed since. */
async function fill(head: number, ts: number): Promise<void> {
  if (asking) return;
  asking = true;
  try {
    const want = Array.from({ length: BACK }, (_, i) => head - 1 - i).filter((n) => !seen.has(n));
    if (!want.length) return;
    const hashes = await ask(want.map((n) => ["chain_getBlockHash", [n]]));
    const raws = await ask(hashes.map((h) => ["state_getStorage", [EVENTS_KEY, h]]));
    raws.forEach((raw, i) => typeof raw === "string" && take(raw, want[i], ts - (head - want[i]) * 12_000));
  } catch {
    // the tape starts with what comes next
  } finally {
    asking = false;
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
  let first = true;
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
    if (first) {
      first = false;
      void fill(block, ts);
    }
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

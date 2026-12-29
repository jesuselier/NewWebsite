"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { Reading } from "@/lib/hub/bags";
import { bytesOf } from "@/lib/hub/myWallet";
import { SPANS, type Who } from "@/lib/hub/whales";
import { readNow, readWas } from "../../portfolio/_components/past";

// Any wallet's holdings (Jesus, Dec 28, 2026: "I should be able to just paste a wallet and get its holding info"), read by
// the member's own browser from Bittensor's public nodes: the address goes nowhere else, this site included.
type Got = { now: Reading; /** A day, a week and 30 days ago; null: still being read. */ was: readonly (Reading | null)[] | null; /** When all of those were read. */ wasAt?: number };
/** Kept while the page is open: a wallet looked at again within two minutes shows at once. */
const kept = new Map<string, Got>();
const FRESH_MS = 120_000;
const fresh = (w: string): Got | null => {
  const got = kept.get(w);
  return got && Date.now() - got.now.t < FRESH_MS ? got : null;
};

/** Undefined: nothing asked. "typo": no such address can exist. */
export function useLook(w: string | undefined): Got | "wait" | "failed" | "typo" | null {
  const [state, setState] = useState<{ w: string; got: Got | "failed" } | null>(null);
  const real = w !== undefined && bytesOf(w) !== null;
  useEffect(() => {
    if (!w || !real) return;
    let on = true;
    const tell = (got: Got | "failed") => {
      if (got !== "failed") kept.set(w, got);
      if (on) setState({ w, got });
    };
    const run = async () => {
      const had = fresh(w);
      if (had) tell(had);
      if (had?.was) return;
      try {
        const now = had?.now ?? (await readNow(w));
        if (!had) tell({ now, was: null });
        // the past is worth showing, not worth failing for
        tell({ now, was: await readWas(w, SPANS.map((s) => s.days)).catch(() => SPANS.map(() => null)) });
      } catch {
        tell("failed");
      }
    };
    void run();
    return () => {
      on = false;
    };
  }, [w, real]);
  if (!w) return null;
  if (!real) return "typo";
  return state?.w === w ? state.got : "wait";
}

// ---------- several at once: the wallets a member starred

const EVERY_MS = 600_000;
const AGAIN_MS = 60_000;
/** What a wallet held a day, a week and a month ago is good for this long. */
const PAST_MS = 3_600_000;
export type Read = ReadonlyMap<string, Got | "failed">;
const NONE: Read = new Map();
let seen: Read = NONE;
const hearing = new Set<() => void>();
const hear = (l: () => void) => {
  hearing.add(l);
  return () => void hearing.delete(l);
};
/** Who asks for a wallet, counted, and when it is read next. */
const wanted = new Map<string, number>();
const next = new Map<string, number>();
let busy = false;
async function readOne(w: string): Promise<void> {
  const tell = (got: Got | "failed") => {
    if (got !== "failed") kept.set(w, got);
    seen = new Map(seen).set(w, got);
    for (const l of hearing) l();
  };
  const had = kept.get(w);
  try {
    const now = fresh(w)?.now ?? (await readNow(w));
    const old = had?.was && Date.now() - (had.wasAt ?? 0) < PAST_MS ? had : null;
    tell({ now, was: old?.was ?? null, wasAt: old?.wasAt });
    if (!old) {
      const was = await readWas(w, SPANS.map((s) => s.days)).catch(() => SPANS.map(() => null));
      tell({ now, was, wasAt: was.every(Boolean) ? Date.now() : 0 });
    }
    next.set(w, Date.now() + EVERY_MS);
  } catch {
    if (!had) tell("failed");
    next.set(w, Date.now() + AGAIN_MS);
  }
}
/** One after the other, so thirty stars are no burst of questions. */
async function readAll(): Promise<void> {
  if (busy || document.visibilityState !== "visible") return;
  busy = true;
  for (let w; (w = [...wanted.keys()].find((x) => (next.get(x) ?? 0) <= Date.now())); ) await readOne(w);
  busy = false;
}
/** These wallets from the chain, each again every ten minutes while somebody looks at them. Not in it yet: being read. */
export function useWallets(ws: readonly string[]): Read {
  const key = ws.join();
  useEffect(() => {
    const names = key.split(",").filter((w) => w && bytesOf(w) !== null);
    if (!names.length) return;
    for (const w of names) wanted.set(w, (wanted.get(w) ?? 0) + 1);
    void readAll();
    const t = setInterval(readAll, 15_000);
    document.addEventListener("visibilitychange", readAll);
    return () => {
      for (const w of names) if (wanted.get(w) === 1) wanted.delete(w);
        else wanted.set(w, wanted.get(w)! - 1);
      clearInterval(t);
      document.removeEventListener("visibilitychange", readAll);
    };
  }, [key]);
  return useSyncExternalStore(hear, () => seen, () => NONE);
}

let asked: Promise<Record<string, Who>> | null = null;
/** Every wallet somebody has put a name to, asked once a visit: the whole list, so nobody learns which one was looked for. */
export function useNames(wanted: boolean): Record<string, Who> | null {
  const [names, setNames] = useState<Record<string, Who> | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    asked ??= fetch("/swarm/api/hub/whales/names").then((r) => (r.ok ? (r.json() as Promise<Record<string, Who>>) : Promise.reject(new Error(String(r.status)))));
    asked.then(
      (all) => on && setNames(all),
      () => {
        asked = null;
        if (on) setNames({});
      },
    );
    return () => {
      on = false;
    };
  }, [wanted]);
  return names;
}

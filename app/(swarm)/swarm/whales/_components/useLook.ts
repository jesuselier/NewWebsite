"use client";

import { useEffect, useState } from "react";
import type { Reading } from "@/lib/hub/bags";
import { bytesOf } from "@/lib/hub/myWallet";
import { SPANS, type Who } from "@/lib/hub/whales";
import { readNow, readWas } from "../../portfolio/_components/past";

// Any wallet's holdings (Jesus, Dec 28, 2026: "I should be able to just paste a wallet and get its holding info"), read by
// the member's own browser from Bittensor's public nodes: the address goes nowhere else, this site included.
type Got = { now: Reading; /** A day, a week and 30 days ago; null: still being read. */ was: readonly (Reading | null)[] | null };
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

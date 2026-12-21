"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  COIN_ASK_START,
  COIN_TICK_MS,
  COIN_TIMEOUT_MS,
  coinAnswered,
  coinAsked,
  coinFailed,
  coinShouldAsk,
  type CoinAsk,
  type CoinStatus,
} from "@/lib/hub/coinAsk";
import type { CgField } from "@/lib/hub/coingecko";

// The crypto Bubbles' coins (Jesus, Dec 17, 2026: "put top 100 coins by market cap only on crypto bubblemaps"): CoinGecko's
// markets list, read by this browser while the crypto heatmap shows Bubbles, never on the server, so the page and its
// cache entries are unchanged. The request's URL, the parse, the rule for what is left out and the tiles are
// lib/hub/coingecko.ts, loaded with the first request (a chunk of its own: a reader who keeps the crypto heatmap on
// Tiles never loads it, and CoinGecko is never asked). When to ask and what each answer does are lib/hub/coinAsk.ts (pure, tested); this
// file holds the page's one state and does the fetch. The heatmap's body reads it (useCoinGecko). The request carries no
// cookie and no referrer (CoinGecko learns only that a browser asked, as for any public API).

export type CoinState = { status: CoinStatus; field: CgField | null };

const IDLE: CoinState = { status: "idle", field: null };
let ask: CoinAsk<CgField> = COIN_ASK_START;
/** What the panel shows: a new object only when the status or the field changes (useSyncExternalStore's snapshot). */
let state: CoinState = IDLE;
const listeners = new Set<() => void>();

function set(next: CoinAsk<CgField>) {
  ask = next;
  if (next.status === state.status && next.field === state.field) return;
  state = { status: next.status, field: next.field };
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function request(): Promise<void> {
  set(coinAsked(ask));
  let timer = 0;
  try {
    const cg = await import("@/lib/hub/coingecko");
    // a time limit by hand (AbortSignal.timeout is missing in older browsers, Safari before 16): the request and its body
    const ctl = new AbortController();
    timer = window.setTimeout(() => ctl.abort(), COIN_TIMEOUT_MS);
    const res = await fetch(cg.CG_MARKETS_URL, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { accept: "application/json" },
      signal: ctl.signal,
    });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const field = cg.cgField(await res.json(), Date.now());
    set(coinAnswered(field, Date.now()));
  } catch {
    // the last good coins stay; with none, the perps
    set(coinFailed(ask, Date.now()));
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * The coins' state ("idle" on the server and at hydration), asking CoinGecko while `on` (the crypto heatmap shows
 * Bubbles): at once the first time, then whenever lib/hub/coinAsk.ts coinShouldAsk says so and the page is visible.
 */
export function useCoinGecko(on: boolean): CoinState {
  const s = useSyncExternalStore(subscribe, () => state, () => IDLE);
  useEffect(() => {
    if (!on) return;
    const tick = () => {
      if (coinShouldAsk(ask, Date.now(), document.visibilityState === "visible")) void request();
    };
    tick();
    const timer = window.setInterval(tick, COIN_TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [on]);
  return s;
}

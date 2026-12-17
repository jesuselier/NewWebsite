"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { CgField } from "@/lib/hub/coingecko";

// The crypto Bubbles' coins (Jesus, Dec 17, 2026: "put top 100 coins by market cap only on crypto bubblemaps"): CoinGecko's
// markets list, read by this browser while the crypto heatmap shows Bubbles, never on the server, so the page and its
// cache entries are unchanged. The request's URL, the parse, the rule for what is left out and the tiles are
// lib/hub/coingecko.ts, loaded with the first request (a chunk of its own: a reader who never picks Bubbles never loads
// it, and CoinGecko is never asked). One store for the page: the heatmap's body drives it (useCoinGecko), the source
// line reads it (useCoinState).
//
// The states: "idle" (never asked), "wait" (the first answer is on its way: the figure keeps the tiles, as while the
// Bubbles code loads), "ok" (the coins), "down" (no answer could be used: an error, a 429, a timeout, a changed format;
// the field shows the perps as before, and the source line says Hyperliquid's). A failure after a good answer keeps the
// good one. While Bubbles is shown and the page is visible, an answer older than FRESH_MS is asked again. The request
// carries no cookie and no referrer (CoinGecko learns only that a browser asked, as for any public API).

export type CoinState = { status: "idle" | "wait" | "ok" | "down"; field: CgField | null };

const IDLE: CoinState = { status: "idle", field: null };
let state: CoinState = IDLE;
let answeredAt = 0;
let asking = false;
const listeners = new Set<() => void>();

/** An answer is asked again after this long while Bubbles is shown (CoinGecko's own list changes about once a minute). */
const FRESH_MS = 120_000;
/** A request that takes longer counts as a failure. */
const TIMEOUT_MS = 10_000;

function publish(next: CoinState) {
  state = next;
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function ask(): Promise<void> {
  if (asking) return;
  asking = true;
  if (state.status === "idle") publish({ status: "wait", field: null });
  try {
    const cg = await import("@/lib/hub/coingecko");
    const res = await fetch(cg.CG_MARKETS_URL, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    publish({ status: "ok", field: cg.cgField(await res.json(), Date.now()) });
  } catch {
    // the last good coins stay; with none, the perps
    if (!state.field) publish({ status: "down", field: null });
  } finally {
    answeredAt = Date.now();
    asking = false;
  }
}

/** The coins' state; "idle" on the server and at hydration. */
export function useCoinState(): CoinState {
  return useSyncExternalStore(subscribe, () => state, () => IDLE);
}

/**
 * The coins' state, asking CoinGecko while `on` (the crypto heatmap shows Bubbles): at once the first time, then when
 * the answer is older than FRESH_MS and the page is visible.
 */
export function useCoinGecko(on: boolean): CoinState {
  const s = useCoinState();
  useEffect(() => {
    if (!on) return;
    const tick = () => {
      if (document.visibilityState === "visible" && Date.now() - answeredAt >= FRESH_MS) void ask();
    };
    tick();
    const timer = window.setInterval(tick, 15_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [on]);
  return s;
}

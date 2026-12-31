"use client";

import { useSyncExternalStore } from "react";

// One shared clock for every age note on the page: it ticks every 30 s and when the reader comes back to the tab. The
// server snapshot is null, so the server HTML and the first client render both use the page's render time (absolute
// "as of 10:02 AM ET" text) and hydrate without a mismatch; after that, ages are relative. It reads the server's time:
// the browser's clock corrected by the skew HubClient measures on its HEAD requests (setClockSkew), since every asOf
// and renderedAt is a server time.

let now = 0;
/** When this page first read the clock in the browser (its load, in practice); 0 before that. */
let loadedAt = 0;
/** The server's clock minus the browser's (ms), when it is off by 10 s or more; else 0. */
let skew = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  now = Date.now() + skew;
  for (const listener of listeners) listener();
}

/** The server's clock minus the browser's, as measured (lib/hub/freshness.ts clockSkew); under 10 s counts as none. */
export function setClockSkew(ms: number): void {
  const next = Number.isFinite(ms) && Math.abs(ms) >= 10_000 ? Math.round(ms) : 0;
  if (next === skew) return;
  if (loadedAt) loadedAt += next - skew;
  skew = next;
  if (now) tick();
}

/** The skew in use (ms): server time = browser time + clockSkew(). */
export function clockSkew(): number {
  return skew;
}

function onVisible() {
  if (document.visibilityState === "visible") tick();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    // nobody read it for a while, and it stood still: right at once, not at the next tick
    if (now) now = Date.now() + skew;
    timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    }
  };
}

function getSnapshot() {
  if (!now) now = loadedAt = Date.now() + skew;
  return now;
}

/** When the page first read the clock in the browser (ms, server time), or the current time if it has not yet. */
export function pageLoadedAt(): number {
  return loadedAt || Date.now() + skew;
}

function getServerSnapshot() {
  return null;
}

/** The time (ms, on the server's clock), updated every 30 s; null during server rendering and hydration. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

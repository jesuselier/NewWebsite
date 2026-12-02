"use client";

import { useSyncExternalStore } from "react";

// One shared clock for every freshness label on the page: it ticks every 30 s and when the reader comes back to the
// tab. The server snapshot is null, so the server HTML and the first client render both use the page's render time
// (absolute "Updated Dec 2, 15:02 UTC" text) and hydrate without a mismatch; after that, ages are relative.

let now = 0;
/** When this page first read the clock in the browser (its load, in practice); 0 before that. */
let loadedAt = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function tick() {
  now = Date.now();
  for (const listener of listeners) listener();
}

function onVisible() {
  if (document.visibilityState === "visible") tick();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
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
  if (!now) now = loadedAt = Date.now();
  return now;
}

/** When the page first read the clock in the browser (ms), or the current time if it has not yet. */
export function pageLoadedAt(): number {
  return loadedAt || Date.now();
}

/** Re-read the clock now (every label updates), e.g. when the "Updating" window of an old copy ends. */
export function tickNow(): void {
  tick();
}

function getServerSnapshot() {
  return null;
}

/** The visitor's time (ms), updated every 30 s; null during server rendering and hydration. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

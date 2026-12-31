"use client";

import { useCallback, useSyncExternalStore } from "react";

const kept = new Map<string, unknown>();
const listeners = new Set<() => void>();
const listen = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** As at the start again, said by another page than the one that shows it. */
export function dropBack(key: string): void {
  kept.delete(key);
  try {
    sessionStorage.removeItem(`swarm-back-${key}`);
  } catch {
    // storage is off: nothing was kept
  }
  for (const l of listeners) l();
}
export const isYesNo = (x: unknown): x is boolean => typeof x === "boolean";

/**
 * How a list was set when a subnet on it was opened, for the way back to it (Dec 30, 2026: "Down most", a subnet, and back,
 * and the list stood by size again). For this tab only, and never sent anywhere; the server's page and the first paint show
 * `start`. `start` and `ok` are constants of the caller's file: what `ok` refuses, an older version wrote.
 */
export function useBack<T>(key: string, start: T, ok: (x: unknown) => x is T): [T, (change: (was: T) => T) => void] {
  const read = useCallback((): T => {
    if (!kept.has(key)) {
      let was: unknown;
      try {
        was = JSON.parse(sessionStorage.getItem(`swarm-back-${key}`) ?? "null");
      } catch {
        // storage is off: as at the start
      }
      kept.set(key, ok(was) ? was : start);
    }
    return kept.get(key) as T;
  }, [key, start, ok]);
  const now = useSyncExternalStore(listen, read, () => start);
  const put = useCallback((change: (was: T) => T) => {
    const next = change(read());
    kept.set(key, next);
    try {
      sessionStorage.setItem(`swarm-back-${key}`, JSON.stringify(next));
    } catch {
      // storage is off: for as long as the page is open
    }
    for (const l of listeners) l();
  }, [key, read]);
  return [now, put];
}

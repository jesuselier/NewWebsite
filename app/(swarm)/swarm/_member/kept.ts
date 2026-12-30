"use client";

import { useSyncExternalStore } from "react";

export type Kept<T> = { /** What is there now, outside a component. */ get: () => readonly T[]; toggle: (x: T) => void; put: (next: readonly T[]) => void; /** What is there stays; the rest as far as there is room. */ add: (more: readonly T[]) => void; /** Null: nothing was ever kept here. */ use: () => readonly T[] | null };

/** A list a member keeps in their own browser (wallets or subnets they follow), never sent to the site. A second tab follows the first. */
export function keptList<T>(key: string, ok: (x: unknown) => x is T, most: number): Kept<T> {
  let list: readonly T[] | null | undefined;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((l) => l());
  const read = (): readonly T[] | null => {
    if (list === undefined) {
      try {
        const got: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
        list = Array.isArray(got) ? got.filter(ok).slice(0, most) : null;
      } catch {
        list = null;
      }
    }
    return list;
  };
  const put = (next: readonly T[]) => {
    list = next.slice(-most);
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {
      // private mode: kept for this page
    }
    tell();
  };
  const other = (e: StorageEvent) => {
    if (e.key !== key && e.key !== null) return;
    list = undefined;
    tell();
  };
  const listen = (l: () => void) => {
    if (!listeners.size) addEventListener("storage", other);
    listeners.add(l);
    return () => {
      listeners.delete(l);
      if (!listeners.size) removeEventListener("storage", other);
    };
  };
  return {
    get: () => read() ?? [],
    put,
    add: (more) => put([...new Set([...(read() ?? []), ...more])].slice(0, most)),
    toggle: (x) => {
      const was = read() ?? [];
      put(was.includes(x) ? was.filter((y) => y !== x) : [...was, x]);
    },
    use: () => useSyncExternalStore(listen, read, () => null),
  };
}

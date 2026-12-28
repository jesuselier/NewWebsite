"use client";

import { useSyncExternalStore } from "react";

// The wallets a member follows (Jesus, Dec 28, 2026: "whale wallets that are moving or I might want to track"), kept in
// this browser only.
const KEY = "swarm-whales";
const NONE: readonly string[] = [];
let list: readonly string[] | null = null;
const listeners = new Set<() => void>();

function read(): readonly string[] {
  if (list === null) {
    try {
      const got: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      list = Array.isArray(got) ? got.filter((x): x is string => typeof x === "string" && /^5[1-9A-HJ-NP-Za-km-z]{47}$/.test(x)).slice(0, 200) : NONE;
    } catch {
      list = NONE;
    }
  }
  return list;
}

export function toggleFollow(w: string): void {
  const was = read();
  list = was.includes(w) ? was.filter((x) => x !== w) : [...was, w];
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // private mode: kept for this page
  }
  for (const l of listeners) l();
}

export function useFollowed(): readonly string[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => NONE,
  );
}

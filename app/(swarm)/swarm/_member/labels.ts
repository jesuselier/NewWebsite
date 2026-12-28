"use client";

import { useSyncExternalStore } from "react";
import { labelsIn, withLabel, type Labels } from "@/lib/hub/whales";

// The names a member gives to wallets (Jesus, Dec 28, 2026: "Add the ability to label a whale wallet"), kept in this
// browser only: nobody else sees them, and they are never sent to the site.
const KEY = "swarm-wallet-labels";
const NONE: Labels = {};
let all: Labels | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

function read(): Labels {
  if (all === null) {
    try {
      all = labelsIn(localStorage.getItem(KEY));
    } catch {
      all = NONE;
    }
  }
  return all;
}

/** An empty name takes the label off. */
export function setLabel(w: string, name: string): void {
  all = withLabel(read(), w, name);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // private mode: kept for this page
  }
  tell();
}

/** Another tab's labels, as they are written. */
const other = (e: StorageEvent) => {
  if (e.key !== KEY && e.key !== null) return;
  all = null;
  tell();
};

export function useLabels(): Labels {
  return useSyncExternalStore(
    (l) => {
      if (!listeners.size) addEventListener("storage", other);
      listeners.add(l);
      return () => {
        listeners.delete(l);
        if (!listeners.size) removeEventListener("storage", other);
      };
    },
    read,
    () => NONE,
  );
}

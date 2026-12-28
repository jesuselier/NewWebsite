"use client";

import { useSyncExternalStore } from "react";
import type { Unit } from "@/lib/hub/subnetView";

// Dollars or TAO, one choice for every number on the subnet pages, kept for the next page the visitor opens (this
// browser only). The server and the first render always show dollars.
const KEY = "swarm-subnet-unit";
const listeners = new Set<() => void>();
let unit: Unit | null = null;

function read(): Unit {
  if (unit === null) {
    try {
      unit = localStorage.getItem(KEY) === "tao" ? "tao" : "usd";
    } catch {
      unit = "usd";
    }
  }
  return unit;
}

export function setUnit(next: Unit): void {
  unit = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // private mode: the choice lasts for this page
  }
  for (const l of listeners) l();
}

/** `usd: false`: the page has no dollar price, so TAO whatever was chosen. */
export function useUnit(usd = true): Unit {
  const u = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    () => "usd" as Unit,
  );
  return usd ? u : "tao";
}

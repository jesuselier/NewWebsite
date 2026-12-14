"use client";

import { useSyncExternalStore } from "react";
import { UNIT_KEY, parseUnit, type ScreenerUnit } from "@/lib/hub/bittensorScreener";

// The subnet screener's τ or $ choice (Jesus, Dec 14, 2026: "build them out"), kept in this browser's localStorage under
// UNIT_KEY so it survives a reload and the page's minute refresh. Every read and write is inside try/catch: a private
// window or blocked storage throws, and the choice then holds for this page only. The server and hydration render τ
// (getServerSnapshot), so a reader who chose $ sees τ until hydration has run; the columns keep their widths either way.

const listeners = new Set<() => void>();
/** The choice made on this page, when storage could not keep it (null: read storage). */
let picked: ScreenerUnit | null = null;

function read(): ScreenerUnit {
  if (picked) return picked;
  try {
    return parseUnit(window.localStorage.getItem(UNIT_KEY));
  } catch {
    return "tao";
  }
}

function onStorage(e: StorageEvent) {
  if (e.key !== UNIT_KEY && e.key !== null) return;
  picked = null;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

/** Stores the reader's choice (in storage when it can) and tells every screener on the page. */
export function setUnit(unit: ScreenerUnit): void {
  picked = null;
  try {
    window.localStorage.setItem(UNIT_KEY, unit);
    if (read() !== unit) picked = unit;
  } catch {
    picked = unit;
  }
  listeners.forEach((l) => l());
}

/** The reader's choice: "tao" (the default) or "usd". */
export function useUnit(): ScreenerUnit {
  return useSyncExternalStore(subscribe, read, () => "tao");
}

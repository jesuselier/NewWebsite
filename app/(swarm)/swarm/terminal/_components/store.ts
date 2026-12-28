"use client";

import { useSyncExternalStore } from "react";
import { FRESH, STARTS, parseSaved, type Layout, type Saved, type ScreenKey } from "@/lib/hub/terminal";

// A member's screens, in their own browser only (Dec 28, 2026; lib/hub/terminal.ts checks what was kept). A second tab of
// the terminal follows the first.
const KEY = "swarm-terminal";
let saved: Saved | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};

function read(): Saved {
  if (saved === null) {
    try {
      saved = parseSaved(localStorage.getItem(KEY));
    } catch {
      saved = FRESH;
    }
  }
  return saved;
}
function write(next: Saved): void {
  saved = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private mode: kept for this page
  }
  tell();
}

export const showScreen = (on: ScreenKey): void => write({ ...read(), on });
/** `layout`: null puts the screen back as it was at the start. */
export function keepLayout(screen: ScreenKey, layout: Layout | null): void {
  const was = read();
  const screens = { ...was.screens };
  if (layout) screens[screen] = layout;
  else delete screens[screen];
  write({ ...was, screens });
}
export const layoutOf = (s: Saved, screen: ScreenKey): Layout => s.screens[screen] ?? STARTS[screen];

const onStorage = (e: StorageEvent) => {
  if (e.key !== KEY && e.key !== null) return;
  saved = null;
  tell();
};
function listen(l: () => void): () => void {
  if (!listeners.size) addEventListener("storage", onStorage);
  listeners.add(l);
  return () => {
    listeners.delete(l);
    if (!listeners.size) removeEventListener("storage", onStorage);
  };
}
export const useSaved = (): Saved => useSyncExternalStore(listen, read, () => FRESH);

const never = () => () => {};
/** Whether this browser's own screens are the ones on the page yet: the server knows only the first. */
export const useReady = (): boolean => useSyncExternalStore(never, () => true, () => false);

const NARROW = "(max-width: 1023px)";
function onWidth(l: () => void): () => void {
  const m = matchMedia(NARROW);
  m.addEventListener("change", l);
  return () => m.removeEventListener("change", l);
}
/** One tile under the other: a phone, or a narrow window. */
export const useNarrow = (): boolean => useSyncExternalStore(onWidth, () => matchMedia(NARROW).matches, () => false);

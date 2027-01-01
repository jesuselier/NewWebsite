"use client";

import { useSyncExternalStore } from "react";
import { FRESH, START, isOne, lookAt, parseSaved, settled, type Layout, type Saved } from "@/lib/hub/terminal";
import { dropBack } from "../../_member/back";
import { addWallets } from "../../portfolio/_components/store";
import { addSubnets } from "../../whales/_components/follow";

// A member's own layout, in their own browser only (Dec 28, 2026; lib/hub/terminal.ts checks what was kept). A second tab of
// the terminal follows the first.
const KEY = "swarm-terminal";
/** The tile a phone has open (back.ts): the Terminal opens on it again. */
export const OPEN_TILE = "terminal-tile";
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

/** Null puts the start back; what the member had arranged stays theirs to go back to. */
export function keepLayout(layout: Layout | null): void {
  const { layout: was, old } = read();
  const mine = layout === null ? (was ?? old) : old;
  write({ v: 2, layout, ...(mine ? { old: mine } : {}) });
}
/** The layout from before the last start, and the one that is on takes its place. */
export function backToOld(): void {
  const { layout, old } = read();
  if (old) write({ v: 2, layout: old, ...(layout ? { old: layout } : {}) });
}
/** What Undo puts back. */
export const keptNow = (): Saved => read();
export const putBack = (was: Saved): void => write(was);
/** A tile that shows whichever subnet was picked last. */
const follows = (l: Layout): boolean => l.tiles.some((t) => isOne(t.kind) && !t.pin);
/** A subnet tapped on another page is the one on the chart when the Terminal opens; false: the member has no tile that could show it. */
export function openOn(n: number): boolean {
  const l = read().layout ?? START;
  if (!follows(l)) return false;
  keepLayout(settled(l, lookAt(l, n)));
  // on a phone that is the chart, whichever tile was open last
  dropBack(OPEN_TILE);
  return true;
}
/** Subnets and wallets once typed into a tile of the first Terminal become stars, and part of the member's portfolio: there is one of each, the same everywhere. */
export function moveIn(): void {
  const { typed, ...now } = read();
  if (!typed) return;
  if (typed.ns.length) addSubnets(typed.ns);
  if (typed.addr.length) addWallets(typed.addr);
  write(now);
}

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
/** Whether openOn has a tile to show a subnet on. */
export const useCanOpen = (): boolean => useSyncExternalStore(listen, () => follows(read().layout ?? START), () => true);

const never = () => () => {};
/** Whether this browser's own layout is the one on the page yet: the server knows only the start. */
export const useReady = (): boolean => useSyncExternalStore(never, () => true, () => false);

const NARROW = "(max-width: 1023px)";
const PHONE = "(max-width: 679px)";
const onWidth = (query: string) => (l: () => void): (() => void) => {
  const m = matchMedia(query);
  m.addEventListener("change", l);
  return () => m.removeEventListener("change", l);
};
const SMALL = "(min-width: 1024px) and (max-width: 1279px)";
const [onNarrow, onPhone, onSmall] = [onWidth(NARROW), onWidth(PHONE), onWidth(SMALL)];
/** One tile under the other: a phone, or a narrow window. */
export const useNarrow = (): boolean => useSyncExternalStore(onNarrow, () => matchMedia(NARROW).matches, () => false);
/** A small window on a computer: some tiles are wider there (terminal.css). */
export const useSmall = (): boolean => useSyncExternalStore(onSmall, () => matchMedia(SMALL).matches, () => false);
/** So narrow that a table shows a name and one number, whatever is beside it. */
export const usePhone = (): boolean => useSyncExternalStore(onPhone, () => matchMedia(PHONE).matches, () => false);

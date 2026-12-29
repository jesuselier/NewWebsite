"use client";

import { useSyncExternalStore } from "react";
import { FRESH, SCREENS, parseSaved, withNews, type Layout, type Saved, type ScreenKey } from "@/lib/hub/terminal";
import { addWallets } from "../../portfolio/_components/store";
import { addSubnets } from "../../whales/_components/follow";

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
/** Subnets once picked for a single list become stars: there is one watchlist, the same everywhere. */
export function ownToStars(): void {
  const was = read();
  const own = SCREENS.flatMap(({ key }) => was.screens[key]?.tiles.flatMap((t) => t.ns ?? []) ?? []);
  if (!own.length) return;
  addSubnets(own);
  const screens: Saved["screens"] = {};
  for (const { key } of SCREENS) {
    const l = was.screens[key];
    if (l) screens[key] = { ...l, tiles: l.tiles.map(({ ns, ...t }) => (ns ? { ...t, all: false } : t)) };
  }
  write({ ...was, screens });
}
/** A wallet once typed into one tile joins the member's portfolio, which is the same everywhere; a screen that had two of them keeps one tile. */
export function ownToBags(): void {
  const was = read();
  const own = SCREENS.flatMap(({ key }) => was.screens[key]?.tiles.flatMap((t) => t.addr ?? []) ?? []);
  if (!own.length) return;
  addWallets(own);
  const screens: Saved["screens"] = {};
  for (const { key } of SCREENS) {
    const l = was.screens[key];
    if (!l) continue;
    const first = l.tiles.find((t) => t.kind === "wallet");
    screens[key] = l.tiles.some((t) => t.addr) ? { ...l, tiles: l.tiles.filter((t) => t.kind !== "wallet" || t === first).map((t) => ({ ...t, addr: undefined })) } : l;
  }
  write({ ...was, screens });
}
/** The first visit with news on the Terminal. */
export function newsToScreens(): void {
  const was = read();
  if (!was.news) write(withNews(was));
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

"use client";

import { useSyncExternalStore } from "react";
import { DCA_DEFAULT, DCA_KEY, choiceText, parseChoice, type DcaChoice } from "@/lib/hub/dca";

// The TAO DCA panel's amount, schedule and range (Jesus, Dec 14, 2026), kept in this browser's localStorage under
// DCA_KEY so the reader's last choice survives a reload and the page's minute refresh. As unitStore.ts: every read and
// write is inside try/catch (a private window or blocked storage throws, and the choice then holds for this page only),
// and the server and hydration render the default, $100 every week over 1Y (getServerSnapshot), so the page renders
// the same with or without storage.

const listeners = new Set<() => void>();
/** The choice made on this page, when storage could not keep it (null: read storage). */
let picked: DcaChoice | null = null;
/** The last stored text and its parsed choice: the same object until the text changes (useSyncExternalStore). */
let last: { raw: string | null; choice: DcaChoice } | null = null;

function read(): DcaChoice {
  if (picked) return picked;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(DCA_KEY);
  } catch {
    return DCA_DEFAULT;
  }
  if (!last || last.raw !== raw) last = { raw, choice: parseChoice(raw) };
  return last.choice;
}

function onStorage(e: StorageEvent) {
  if (e.key !== DCA_KEY && e.key !== null) return;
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

/** Stores the reader's choice (in storage when it can) and tells the panel. */
export function setDca(next: DcaChoice): void {
  picked = null;
  try {
    window.localStorage.setItem(DCA_KEY, choiceText(next));
    if (choiceText(read()) !== choiceText(next)) picked = next;
  } catch {
    picked = next;
  }
  listeners.forEach((l) => l());
}

/** The reader's choice; the default on the server and at hydration. */
export function useDca(): DcaChoice {
  return useSyncExternalStore(subscribe, read, () => DCA_DEFAULT);
}

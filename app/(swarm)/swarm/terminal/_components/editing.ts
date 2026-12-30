"use client";

import { useSyncExternalStore } from "react";

// The Terminal's Edit button is in the page's bar, which the server draws, and what it does is in the Terminal
// (Jesus, Dec 30, 2026: "it should be modular, maybe the top right have an edit button where people can edit what they
// want on the terminal"): this is what they share.
export type Ask = "edit" | "add" | "over" | "help";
let on = false;
let answer: ((a: Ask) => void) | null = null;
const listeners = new Set<() => void>();

const listen = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** Whether the tiles are being arranged now. */
export const useEditing = (): boolean => useSyncExternalStore(listen, () => on, () => false);
export function setEditing(next: boolean): void {
  if (on === next) return;
  on = next;
  for (const l of listeners) l();
}

/** What the bar's buttons ask for; nothing before the Terminal is there to do it. */
export const ask = (a: Ask): void => answer?.(a);
export function answerWith(to: (a: Ask) => void): () => void {
  answer = to;
  return () => {
    answer = null;
    setEditing(false);
  };
}

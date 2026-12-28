"use client";

import { useSyncExternalStore } from "react";
import { parseBook, putLines, type Book, type Drawn } from "@/lib/hub/chartTools";

// The lines a member drew, by subnet and unit, in their own browser only (Dec 28, 2026). Every chart of the same subnet
// shows them, and a second tab follows the first.
const KEY = "swarm-lines";
const NONE: Book = {};
let book: Book | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  for (const l of listeners) l();
};

function read(): Book {
  if (book === null) {
    try {
      book = parseBook(localStorage.getItem(KEY));
    } catch {
      book = NONE;
    }
  }
  return book;
}
export function keepLines(key: string, lines: readonly Drawn[]): void {
  book = putLines(read(), key, lines);
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, by: book }));
  } catch {
    // private mode: kept for this page
  }
  tell();
}

const onStorage = (e: StorageEvent) => {
  if (e.key !== KEY && e.key !== null) return;
  book = null;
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
export const useBook = (): Book => useSyncExternalStore(listen, read, () => NONE);

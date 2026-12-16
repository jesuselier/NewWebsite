"use client";

import { useSyncExternalStore } from "react";
import { findFold, type ScreenerItem } from "@/lib/hub/bittensorScreener";

// The quick subnet search (Jesus, Dec 16, 2026: "a tab on the top so i can just search subnets really fast if I need
// to or on the side that takes me to the subnet screener"): the sidebar's field from 1,024 px, the top bar's search
// button below (QuickFind.tsx). It has no subnet list of its own: the Subnet screener (ScreenerTable.tsx) hands this
// store its live rows, the same array it draws (nothing copied into the page's HTML or RSC payload), and the search
// reads them only while its results are open. A choice goes back to the screener as a request (quickGo): the screener
// shows that row (its own search set to the subnet when the row is not on screen), opens its detail, scrolls it into
// view under the top bar and marks it. Nothing is stored and nothing is fetched.

/** A screener row as the quick search reads it (the screener's own live item). */
export type QuickRow = Pick<ScreenerItem, "netuid" | "name" | "rank" | "logo" | "priceTao" | "d1">;

/** At most this many subnets in the results, then the "Open the screener" row. */
export const QUICK_MAX = 8;

/** Text as the quick search compares it: the screener's fold (case, accents, full-width forms, τ as t), then letters
 * and digits only, so spaces and punctuation never matter ("404 gen" finds 404-GEN, "lium io" finds lium.io). */
export function quickKey(s: string): string {
  return findFold(s).replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * A query: its key (quickKey), the subnet number it names, if any, and whether names are looked at too. "64" names
 * SN64 and is looked for in the names; "sn64", "SN 64", "sn-64", "#64" and "subnet 64" name SN64 only. "sn", "#" or
 * "subnet" alone is name text here (a name may start with it). Null for nothing to search.
 */
export type QuickQuery = { key: string; netuid: number | null; inName: boolean };
const QUICK_NUMBER = /^(sn|subnet)?(\d{1,5})$/;
export function parseQuick(raw: string): QuickQuery | null {
  const key = quickKey(raw);
  if (!key) return null;
  const m = QUICK_NUMBER.exec(key);
  if (!m) return { key, netuid: null, inName: true };
  const prefixed = !!m[1] || findFold(raw).startsWith("#");
  return { key, netuid: Number(m[2]), inName: !prefixed };
}

// each name's key, kept (about 140 names, and they rarely change)
const nameKeys = new Map<string, string>();
function nameKey(name: string): string {
  let k = nameKeys.get(name);
  if (k === undefined) {
    k = quickKey(name);
    if (nameKeys.size > 2000) nameKeys.clear();
    nameKeys.set(name, k);
  }
  return k;
}

/** Larger subnets first: Cap # (rank by market cap), then the netuid; a subnet without a rank last. */
function byRank(a: QuickRow, b: QuickRow): number {
  const ra = a.rank ?? Number.MAX_SAFE_INTEGER;
  const rb = b.rank ?? Number.MAX_SAFE_INTEGER;
  return ra - rb || a.netuid - b.netuid;
}

/**
 * The results for a query, at most `max`: the subnet the number names first, then the names that start with the
 * query, then the names that contain it, each group by market cap. Empty for no query.
 */
export function quickMatches<T extends QuickRow>(rows: readonly T[], raw: string, max: number = QUICK_MAX): T[] {
  const q = parseQuick(raw);
  if (!q) return [];
  const exact: T[] = [];
  const starts: T[] = [];
  const within: T[] = [];
  for (const r of rows) {
    if (q.netuid !== null && r.netuid === q.netuid) {
      exact.push(r);
      continue;
    }
    if (!q.inName) continue;
    const at = nameKey(r.name).indexOf(q.key);
    if (at === 0) starts.push(r);
    else if (at > 0) within.push(r);
  }
  return [...exact, ...starts.sort(byRank), ...within.sort(byRank)].slice(0, Math.max(0, max));
}

/** Input types that take no text: "/" pressed on one of them is the shortcut. */
const NO_TEXT = new Set(["button", "checkbox", "radio", "range", "color", "file", "submit", "reset", "image"]);

/** Whether a key press lands in something that takes text (a text field, a text area, a select, editable content). */
export function typingIn(target: unknown): boolean {
  const el = target as { tagName?: unknown; type?: unknown; isContentEditable?: unknown } | null;
  if (!el || typeof el.tagName !== "string") return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") return !NO_TEXT.has(String(el.type || "text").toLowerCase());
  return el.isContentEditable === true;
}

/**
 * The "/" shortcut (the key in Jesus's reference screenshot): "/" with no Ctrl, Alt or Meta (Shift is allowed: some keyboards need it for "/"),
 * not while typing in a field, not mid-composition and not when the page already handled the key.
 */
export function isSlashKey(e: {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  target: unknown;
}): boolean {
  if (e.key !== "/" || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.defaultPrevented) return false;
  return !typingIn(e.target);
}

// ---------- the screener's rows ----------

const NONE: readonly QuickRow[] = [];
let rows: readonly QuickRow[] = NONE;
const rowListeners = new Set<() => void>();

/** The screener's live rows (ScreenerTable.tsx, each time they change; NONE when it goes). */
export function publishQuickRows(next: readonly QuickRow[]): void {
  if (next === rows) return;
  rows = next;
  rowListeners.forEach((l) => l());
}

function subscribeRows(listener: () => void): () => void {
  rowListeners.add(listener);
  return () => {
    rowListeners.delete(listener);
  };
}
const subscribeNone = (): (() => void) => () => {};
const readRows = (): readonly QuickRow[] => rows;
const serverRows = (): readonly QuickRow[] => NONE;

/** The screener's rows; `live`: follow their changes (only while the results show, so a closed search never redraws). */
export function useQuickRows(live: boolean): readonly QuickRow[] {
  return useSyncExternalStore(live ? subscribeRows : subscribeNone, readRows, serverRows);
}

// ---------- a choice, sent to the screener ----------

/** A choice: a subnet (`netuid`), or the screener itself (`netuid` null) with its search set to `text` when there is
 * any. */
export type QuickGo = { netuid: number | null; text: string };

const goListeners = new Set<(go: QuickGo) => void>();

/** The screener listens for choices while it is on the page. */
export function onQuickGo(listener: (go: QuickGo) => void): () => void {
  goListeners.add(listener);
  return () => {
    goListeners.delete(listener);
  };
}

/** Sends a choice to the screener; false when no screener listens (the panel has no rows). */
export function quickGo(go: QuickGo): boolean {
  goListeners.forEach((l) => l(go));
  return goListeners.size > 0;
}

// ---------- landing (the screener calls these once the row or the panel is drawn) ----------

/** Space kept above what a choice scrolls to: about one row of the table, so the row never sits flush under the bar. */
export const LAND_ROOM = 44;

/** The bottom of the sticky top bar under 1,024 px (0 from 1,024 px, where the sidebar is beside the page). */
function barBottom(): number {
  if (!window.matchMedia("(max-width: 1023px)").matches) return 0;
  const side = document.querySelector(".side");
  return side ? Math.max(0, side.getBoundingClientRect().bottom) : 0;
}

/** Scrolls the page so `el`'s top sits `room` px under the top bar (at once: the row's mark shows where it went). */
export function landOn(el: Element, room: number = LAND_ROOM): void {
  const top = el.getBoundingClientRect().top + window.scrollY - barBottom() - room;
  window.scrollTo({ top: Math.max(0, Math.round(top)), behavior: "instant" });
}

/** How long a landed row stays marked. */
export const MARK_MS = 1600;

const marks = new WeakMap<Element, number>();

/** Marks a landed row for MARK_MS (data-hit, which React never renders: a background that fades out, held still with
 * reduced motion); a new mark on the same row starts again. */
export function markRow(tr: HTMLElement): void {
  window.clearTimeout(marks.get(tr));
  tr.removeAttribute("data-hit");
  void tr.offsetWidth;
  tr.setAttribute("data-hit", "");
  marks.set(
    tr,
    window.setTimeout(() => tr.removeAttribute("data-hit"), MARK_MS),
  );
}

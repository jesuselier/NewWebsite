"use client";

import { useSyncExternalStore } from "react";
import { findAt, findFold, findKey, rowOnScreen, screenerFold, type ScreenerItem } from "@/lib/hub/bittensorScreener";
import type { LiveChain, LiveData } from "@/lib/hub/live";
import { readLive, subscribeLive } from "./liveStore";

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

/** Text as the quick search reads it: the screener's fold (case, accents, full-width forms, τ as t), then letters and
 * digits only (bittensorScreener.ts findKey), so spaces and punctuation never decide a number or an empty query. */
export const quickKey = findKey;

/**
 * A query: its folded text (findFold) and key (quickKey), the subnet number it names, if any, and whether names are
 * looked at too. "64" names SN64 and is looked for in the names; "sn64", "SN 64", "sn-64", "#64" and "subnet 64" name
 * SN64 only. "sn", "#" or "subnet" alone is name text here (a name may start with it). Null for nothing to search
 * (no letter or digit).
 */
export type QuickQuery = { text: string; key: string; netuid: number | null; inName: boolean };
const QUICK_NUMBER = /^(sn|subnet)?(\d{1,5})$/;
export function parseQuick(raw: string): QuickQuery | null {
  const key = quickKey(raw);
  if (!key) return null;
  const text = findFold(raw);
  const m = QUICK_NUMBER.exec(key);
  if (!m) return { text, key, netuid: null, inName: true };
  const prefixed = !!m[1] || text.startsWith("#");
  return { text, key, netuid: Number(m[2]), inName: !prefixed };
}

/** Larger subnets first: Cap # (rank by market cap), then the netuid; a subnet without a rank last. */
function byRank(a: QuickRow, b: QuickRow): number {
  const ra = a.rank ?? Number.MAX_SAFE_INTEGER;
  const rb = b.rank ?? Number.MAX_SAFE_INTEGER;
  return ra - rb || a.netuid - b.netuid;
}

/**
 * The results for a query, at most `max`: the subnet the number names first, then the names that start with the
 * query, then the names that contain it, each group by market cap. Names are read as the screener's own search reads
 * them (bittensorScreener.ts findAt: part of the name, or from one of its words' start with spaces and punctuation set
 * aside), so the screener, searched for the same text, shows every subnet listed here. Empty for no query.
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
    const at = findAt(r.name, q.text);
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
// The screener draws its rows at the chain read its panel last showed: far from the screen a panel keeps its last live
// numbers (liveStore.ts PanelGate, Dec 20, 2026), while the quick search, outside the panels, stays live. So with its
// rows the screener hands over the read they are at (`at`) and its own way to make them at another read (`again`, its
// live derivation): the search gets the screener's own array while that read is the newest, else the screener's rows
// at the newest read, made once per read.

const NONE: readonly QuickRow[] = [];
let rows: readonly QuickRow[] = NONE;
let at: LiveChain | null = null;
let again: ((bt: LiveChain | null) => readonly QuickRow[]) | null = null;
/** The rows made at a newer read than the screener's, and that read. */
let made: { bt: LiveChain | null; rows: readonly QuickRow[] } | null = null;
const rowListeners = new Set<() => void>();

/**
 * The screener's live rows (ScreenerTable.tsx, each time they change; NONE when it goes), with the chain read they are
 * at and how to make them at another one (none: these rows, whatever the read).
 */
export function publishQuickRows(next: readonly QuickRow[], drawnAt: LiveChain | null = null, makeAt: ((bt: LiveChain | null) => readonly QuickRow[]) | null = null): void {
  if (next === rows && drawnAt === at && makeAt === again) return;
  rows = next;
  at = drawnAt;
  again = makeAt;
  made = null;
  rowListeners.forEach((l) => l());
}

/** Follows the rows: `listener` is told once per new array published, until the returned function is called. */
export function subscribeRows(listener: () => void): () => void {
  rowListeners.add(listener);
  return () => {
    rowListeners.delete(listener);
  };
}
const subscribeNone = (): (() => void) => () => {};
/** Follows the rows and the live chain read. */
function subscribeRowsLive(listener: () => void): () => void {
  const offRows = subscribeRows(listener);
  const offLive = subscribeLive(listener);
  return () => {
    offRows();
    offLive();
  };
}
/** The rows at the newest chain read: the screener's own array when it drew that read (or published no way to make
 * others), else its rows made at that read (the same array until a newer read or new rows). */
export const quickRowsNow = (): readonly QuickRow[] => {
  if (!again) return rows;
  const live = readLive();
  const bt = live ? ((live.data as LiveData).bt ?? null) : null;
  if (bt === at) return rows;
  if (!made || made.bt !== bt) made = { bt, rows: again(bt) };
  return made.rows;
};
const serverRows = (): readonly QuickRow[] => NONE;

/** The screener's rows at the newest chain read; `live`: follow their changes (only while the results show, so a
 * closed search never redraws). */
export function useQuickRows(live: boolean): readonly QuickRow[] {
  return useSyncExternalStore(live ? subscribeRowsLive : subscribeNone, quickRowsNow, serverRows);
}

// ---------- a choice, sent to the screener ----------

/** A choice: a subnet (`netuid`), or the screener itself (`netuid` null) with its search set to `text` when there is
 * any; `pointer`: made with a tap or a click (the landed row then takes the focus without a focus ring). */
export type QuickGo = { netuid: number | null; text: string; pointer?: boolean };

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

/** The screener's search as a choice leaves it (null: unchanged). `now`: the table's rows in their order, its search
 * text and whether Show all is open; `quickSet`: the text this search last put there (null once the reader types).
 * - A subnet: its row on screen as the table stands, nothing changes; on screen with no search (in the top 10, or
 *   Show all open), the search is cleared, so a filter left by an earlier choice or typed by the reader never hides the
 *   rest; else `SN64` style text, so a row past the top 10 shows.
 * - "Open the screener" with text: that text (its 40 characters). With nothing typed: the screener as it is, except
 *   that a search this search put there is cleared ("just to the screener"); the reader's own search is kept. */
export function goFind(
  go: QuickGo,
  now: { rows: readonly { netuid: number; name: string }[]; find: string; all: boolean },
  quickSet: string | null,
): string | null {
  if (go.netuid === null) {
    if (go.text) return go.text.slice(0, 40);
    return now.find !== "" && now.find === quickSet ? "" : null;
  }
  const n = go.netuid;
  const seen = (find: string) => rowOnScreen(now.rows, screenerFold(now.rows, find).fold, n, now.all);
  if (seen(now.find)) return null;
  if (now.find !== "" && seen("")) return "";
  return `SN${n}`;
}

// ---------- the combobox's keys ----------

/** What a key in the search field does, given whether its results are open (`open`), the highlighted row (`active`)
 * and the number of subnets listed (`found`; "Open the screener" is one more row, last): "open" the results with the
 * first row highlighted, "move" the highlight to row `to` (the arrows wrap), "pick" row `at`, "close" (Escape: cleared
 * and closed), or null (the key is the field's own; nothing while an IME composition is under way). */
export type QuickStep = { do: "open" } | { do: "move"; to: number } | { do: "pick"; at: number } | { do: "close" } | null;
export function quickStep(
  e: { key: string; isComposing?: boolean; keyCode?: number },
  open: boolean,
  active: number,
  found: number,
): QuickStep {
  if (e.isComposing || e.keyCode === 229) return null;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    if (!open) return { do: "open" };
    const n = found + 1;
    return { do: "move", to: (active + (e.key === "ArrowDown" ? 1 : n - 1)) % n };
  }
  if (e.key === "Enter") return open ? { do: "pick", at: Math.min(active, found) } : null;
  if (e.key === "Escape") return { do: "close" };
  return null;
}

// ---------- landing (the screener calls these once the row or the panel is drawn) ----------

/** Space kept between the sticky bars and a landed row: 12 px, as the hub's panels land (their scroll margin is the
 * bars plus 12). */
export const LAND_ROOM = 12;
/** How much of an opened detail should show under its row for the row to land with its panel's head instead. */
export const LAND_DETAIL = 160;

/** Where the page scrolls to for a chosen row (a pure plan; landRow measures and scrolls). Rects are the window's;
 * `margin` is the panel's scroll margin, `cover` the bottom of the sticky bars once they stick (coverBottom).
 * - With the panel's head at its scroll margin, the row and the first LAND_DETAIL px of its detail fit in the window:
 *   the panel lands there, so its title, the screener's search (with a SN64 style filter in it) and the column labels
 *   show with the row.
 * - Else the row lands LAND_ROOM px under the bars, its detail under it. */
export function landPlan(m: {
  scrollY: number;
  vh: number;
  panelTop: number;
  margin: number;
  rowTop: number;
  rowH: number;
  detailH: number;
  cover: number;
}): number {
  const rowThen = m.rowTop - m.panelTop + m.margin;
  const top =
    rowThen >= m.cover && rowThen + m.rowH + Math.min(m.detailH, LAND_DETAIL) <= m.vh - 16
      ? m.scrollY + m.panelTop - m.margin
      : m.scrollY + m.rowTop - m.cover - LAND_ROOM;
  return Math.max(0, Math.round(top));
}

/** The bottom of what sticks at the top of the window over `el` once it is scrolled to: the top bar under 1,024 px
 * (0 from 1,024 px, where the sidebar is beside the page), and the Bittensor tabs (#bittensor .bt-jump, 44 px, sticky
 * at the top or under the top bar) when `el` is in that section. */
export function coverBottom(el: Element): number {
  let bottom = 0;
  if (window.matchMedia("(max-width: 1023px)").matches) {
    const side = document.querySelector(".side");
    if (side) bottom = Math.max(0, side.getBoundingClientRect().bottom);
  }
  const jump = el.closest("#bittensor")?.querySelector(".bt-jump");
  if (jump && jump.getClientRects().length > 0) {
    const stuck = parseFloat(getComputedStyle(jump).top) || 0;
    bottom = Math.max(bottom, stuck + jump.getBoundingClientRect().height);
  }
  return bottom;
}

/** Scrolls the page (at once: the row's mark shows where it went) so a chosen row shows as landPlan says. */
export function landRow(tr: HTMLElement, panel: Element | null, detail: Element | null): void {
  const r = tr.getBoundingClientRect();
  const p = panel ? panel.getBoundingClientRect() : null;
  const top = landPlan({
    scrollY: window.scrollY,
    vh: window.innerHeight,
    panelTop: p ? p.top : r.top,
    margin: panel ? parseFloat(getComputedStyle(panel).scrollMarginTop) || 0 : 0,
    rowTop: r.top,
    rowH: r.height,
    detailH: detail ? detail.getBoundingClientRect().height : 0,
    cover: coverBottom(tr),
  });
  window.scrollTo({ top, behavior: "instant" });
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

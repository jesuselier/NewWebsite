"use client";

import { useSyncExternalStore } from "react";
import { HEAT_VIEW_KEYS, parseHeatView, type HeatKind, type HeatView } from "@/lib/hub/charts/bubbleView";

// Each heatmap's Tiles or Bubbles choice (Jesus, Dec 16, 2026), kept in this browser's localStorage under its own key
// (HEAT_VIEW_KEYS) so it survives a reload and the page's refresh; nothing is sent anywhere. unitStore.ts's pattern:
// every read and write is inside try/catch (a private window or blocked storage throws, and the choice then holds for
// this page only). The server and hydration render Tiles (getServerSnapshot), so a reader who chose Bubbles sees the
// tiles until hydration has run. On tablets and phones the field has the tiles' height; on desktop it is taller, and
// html[data-hv] (set from storage by the page's inline script, bubbleView.ts heatViewScript, before the first paint, and
// kept in step here by markViews) lets charts-heatmap.css hold that height from the start, so nothing moves when the
// field swaps in.

type Store = { key: string; listeners: Set<() => void>; picked: HeatView | null };

const stores: Record<HeatKind, Store> = {
  mkt: { key: HEAT_VIEW_KEYS.mkt, listeners: new Set(), picked: null },
  sn: { key: HEAT_VIEW_KEYS.sn, listeners: new Set(), picked: null },
};

function readStore(s: Store): HeatView {
  if (s.picked) return s.picked;
  try {
    return parseHeatView(window.localStorage.getItem(s.key));
  } catch {
    return "tiles";
  }
}

/** html[data-hv]: the heatmaps shown as Bubbles ("mkt", "sn"), for charts-heatmap.css's reserved desktop height. */
function markViews() {
  const on = (Object.keys(stores) as HeatKind[]).filter((k) => readStore(stores[k]) === "bubbles");
  const root = document.documentElement;
  if (on.length) root.setAttribute("data-hv", on.join(" "));
  else root.removeAttribute("data-hv");
}

function onStorage(e: StorageEvent) {
  for (const s of Object.values(stores)) {
    if (e.key !== s.key && e.key !== null) continue;
    s.picked = null;
    markViews();
    s.listeners.forEach((l) => l());
  }
}

let watching = 0;
function subscribeStore(s: Store, listener: () => void): () => void {
  s.listeners.add(listener);
  if (watching++ === 0) window.addEventListener("storage", onStorage);
  return () => {
    s.listeners.delete(listener);
    if (--watching === 0) window.removeEventListener("storage", onStorage);
  };
}

const readMkt = () => readStore(stores.mkt);
const readSn = () => readStore(stores.sn);
const subscribeMkt = (l: () => void) => subscribeStore(stores.mkt, l);
const subscribeSn = (l: () => void) => subscribeStore(stores.sn, l);

/** Stores the reader's choice for one heatmap (in storage when it can) and tells that heatmap. */
export function setHeatView(which: HeatKind, view: HeatView): void {
  const s = stores[which];
  s.picked = null;
  try {
    window.localStorage.setItem(s.key, view);
    if (readStore(s) !== view) s.picked = view;
  } catch {
    s.picked = view;
  }
  markViews();
  s.listeners.forEach((l) => l());
}

/**
 * The Bubbles view could not load (its chunk failed: a dropped connection, or a deploy since the page loaded): this
 * heatmap shows Tiles again for this page, its switch with it. The stored choice stays, so a reload or the next visit
 * tries Bubbles again.
 */
export function dropHeatView(which: HeatKind): void {
  const s = stores[which];
  s.picked = "tiles";
  markViews();
  s.listeners.forEach((l) => l());
}

/** The crypto heatmap's choice: "tiles" (the default) or "bubbles". */
export function useMarketView(): HeatView {
  return useSyncExternalStore(subscribeMkt, readMkt, () => "tiles");
}

/** The subnet heatmap's choice: "tiles" (the default) or "bubbles". */
export function useSubnetView(): HeatView {
  return useSyncExternalStore(subscribeSn, readSn, () => "tiles");
}

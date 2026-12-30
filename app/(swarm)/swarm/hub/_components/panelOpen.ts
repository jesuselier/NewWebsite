"use client";

import { useState, useSyncExternalStore } from "react";
import { PANEL_OF } from "@/lib/hub/hubParts";

// Which panel the hub is showing (Dec 30, 2026; Jesus: "make sure loading times are crisp for members"). One panel is on
// screen at a time (lib/hub/hubParts.ts partsScript keeps html[data-panel]), so only that one comes with the page: the
// others are made in the browser while it has nothing else to do, and are there by the time they are asked for
// (PanelShell.tsx). The page was 25,000 elements before. An effect in a panel runs once the panel has been on screen, so
// nothing another panel needs may hang on one.

/** The panel in the server's HTML, the same for everyone; a link to another one is opened as soon as the page runs. Always
 * open: the search in the bar takes its list from the screener, and lands in it (quickFindStore.ts), from any panel. */
const FIRST = "screener";

function follow(changed: () => void): () => void {
  const seen = new MutationObserver(changed);
  seen.observe(document.documentElement, { attributeFilter: ["data-panel"] });
  return () => seen.disconnect();
}

/** Whether panel `id` is the one on screen. The macro table is in the heatmap's panel; no panel named, all of them show. */
function shows(id: string): boolean {
  const on = document.documentElement.dataset.panel;
  return !on || id === FIRST || (PANEL_OF[id] ?? id) === on || (id === "crypto-heatmap" && on === "us-macro");
}

/** True from the first time panel `id` is on screen; it then stays as the reader left it. */
export function usePanelOpen(id: string): boolean {
  const on = useSyncExternalStore(follow, () => shows(id), () => id === FIRST);
  const [was, setWas] = useState(on);
  if (on && !was) setWas(true);
  return on || was;
}

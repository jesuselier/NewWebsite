"use client";

import { useLayoutEffect } from "react";

/**
 * The script before the Terminal's two sides (DeskView.tsx) names the open panel before anything is drawn. A browser runs a
 * script only in a page it has loaded, and a member who comes by a tab loads none (Opening.tsx, Dec 31, 2026): then it runs
 * here, before anything is drawn too. Once in a page: it listens for the links between the panels from then on.
 */
export default function DeskStart({ js }: { js: string }) {
  useLayoutEffect(() => {
    if (document.documentElement.dataset.panel) return;
    const run = Object.assign(document.createElement("script"), { textContent: js });
    document.head.append(run);
    run.remove();
  }, [js]);
  return null;
}

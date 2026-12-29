"use client";

import { useEffect, useState } from "react";
import { NEWS_URL, ask } from "@/lib/hub/deskAsk";
import type { NewsView } from "@/lib/hub/news";

const EVERY_MS = 120_000;
/** After an answer that did not come, and after one from before X was asked again: the server does that right after it answers. */
const SOON_MS = 20_000;
/** An answer this old was handed out before the newer one was there. */
const OLD_MS = 180_000;

/** The teams' posts (api/hub/news), while a tile shows them and the page is looked at; the last ones stay up when the next don't come. */
export function useNews(on: boolean): { data: NewsView | null; failed: boolean } {
  const [state, setState] = useState<{ data: NewsView | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    if (!on) return;
    let here = true;
    let asking = false;
    let due = 0;
    let soon = true;
    let shown = "";
    const go = async () => {
      if (asking || document.visibilityState !== "visible" || Date.now() < due) return;
      asking = true;
      try {
        const res = await ask(NEWS_URL, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(String(res.status));
        const text = await res.text();
        const data = JSON.parse(text) as NewsView;
        const old = Date.now() - data.at >= OLD_MS;
        due = Date.now() + (old && soon ? SOON_MS : EVERY_MS);
        soon = !old;
        // decided here: what is given to setState runs later, when `shown` is this answer already
        const same = text === shown;
        shown = text;
        if (here) setState((was) => (same && !was.failed ? was : { data, failed: false }));
      } catch {
        due = Date.now() + SOON_MS;
        if (here) setState((was) => ({ data: was.data, failed: true }));
      } finally {
        asking = false;
      }
    };
    void go();
    const t = setInterval(go, 5_000);
    document.addEventListener("visibilitychange", go);
    return () => {
      here = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", go);
    };
  }, [on]);
  return state;
}

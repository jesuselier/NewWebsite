"use client";

import { useEffect, useState } from "react";
import { NEWS_URL, ask } from "@/lib/hub/deskAsk";
import { SLOW_MS, nextNews, type NewsView } from "@/lib/hub/news";

/** The news as our server has it (api/hub/news), while a tile shows them and the page is looked at; the last ones stay up when the next don't come. */
export function useNews(on: boolean): { data: NewsView | null; failed: boolean } {
  const [state, setState] = useState<{ data: NewsView | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    if (!on) return;
    let here = true;
    let asking = false;
    let due = 0;
    let tries = 0;
    let shown = "";
    const go = async () => {
      if (asking || document.visibilityState !== "visible" || Date.now() < due) return;
      asking = true;
      try {
        const res = await ask(NEWS_URL, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(String(res.status));
        const text = await res.text();
        const data = JSON.parse(text) as NewsView;
        // by the server's clock: a member's own can be wrong
        const next = data.off ? { wait: SLOW_MS, tries: 0 } : nextNews((Date.parse(res.headers.get("Date") ?? "") || Date.now()) - data.at, tries);
        due = Date.now() + next.wait;
        tries = next.tries;
        // decided here: what is given to setState runs later, when `shown` is this answer already
        const same = text === shown;
        shown = text;
        if (here) setState((was) => (same && !was.failed ? was : { data, failed: false }));
      } catch {
        due = Date.now() + nextNews(Infinity, 0).wait;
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

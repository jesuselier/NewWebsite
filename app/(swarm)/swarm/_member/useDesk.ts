"use client";

import { useEffect, useState } from "react";
import { ask as askFor, deskUrl, keepDesk, lastDesk, type DeskPage } from "@/lib/hub/deskAsk";

const EVERY_MS = 5 * 60_000;
/** After an answer that did not come. */
const AGAIN_MS = 20_000;
/** After an old answer (X-Made: when it was made): the server makes a newer one right after it hands one out. */
const SOON_MS = 15_000;

/**
 * A members' page's numbers (api/hub/desk): asked when it opens, every five minutes while it is looked at, and at once when
 * the tab comes back to older ones (Jesus, Dec 28, 2026: "it should be often enough people can use the info like a trading
 * terminal"). Prices and trades between two answers are live already (livePoll.ts, tapeStore.ts). The last answer stays
 * up while the next is on its way or does not come. The page itself asks first (DeskFirst.tsx), before this has loaded.
 * The answer of a visit less than half an hour ago stands there until the new one comes (deskAsk.ts), so a page opened
 * again is not empty first.
 * Null: nothing on the page needs it, so it is not asked for.
 */
export function useDesk<T>(page: DeskPage | null): { data: T | null; failed: boolean } {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    if (page === null) return;
    let on = true;
    let asking = false;
    let due = 0;
    let soon = 2;
    let shown = "";
    const ask = async () => {
      if (asking || document.visibilityState !== "visible" || Date.now() < due) return;
      asking = true;
      try {
        const res = await askFor(deskUrl(page), { signal: AbortSignal.timeout(65_000) });
        // no member any more, or signed out in another tab: this address shows what Swarm is
        if (res.status === 403) {
          keepDesk(page, null, 0);
          return location.reload();
        }
        if (!res.ok) throw new Error(String(res.status));
        const text = await res.text();
        const data = JSON.parse(text) as T;
        const old = Date.now() - Number(res.headers.get("X-Made") ?? Infinity) >= EVERY_MS;
        soon = old ? soon - 1 : 2;
        due = Date.now() + (old && soon >= 0 ? SOON_MS : EVERY_MS);
        // the same numbers once more: the page has them. Said before the state is set: what is given to setState can run
        // later, when `shown` is this answer already, and a new answer was then taken for the old one
        const same = text === shown;
        shown = text;
        if (on) setState((was) => (same && was.data ? (was.failed ? { data: was.data, failed: false } : was) : { data, failed: false }));
        keepDesk(page, text, Number(res.headers.get("X-Made") ?? Date.now()));
      } catch {
        due = Date.now() + AGAIN_MS;
        if (on) setState((was) => ({ data: was.data, failed: true }));
      } finally {
        asking = false;
      }
    };
    const last = lastDesk<T>(page);
    if (last) queueMicrotask(() => on && setState((was) => (was.data ? was : { data: last, failed: false })));
    void ask();
    const t = setInterval(ask, 5_000);
    document.addEventListener("visibilitychange", ask);
    // the signal is back: what failed without it is asked for at once
    const back = () => {
      due = 0;
      void ask();
    };
    addEventListener("online", back);
    return () => {
      on = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
      removeEventListener("online", back);
    };
  }, [page]);
  return state;
}

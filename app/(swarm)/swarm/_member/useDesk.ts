"use client";

import { useEffect, useState } from "react";

const EVERY_MS = 10 * 60_000;
/** After an answer that did not come. */
const AGAIN_MS = 20_000;

/**
 * A members' page's numbers (api/hub/desk): asked when it opens, every ten minutes while it is looked at, and at once when
 * the tab comes back to older ones (Jesus, Dec 28, 2026: "it should be often enough people can use the info like a trading
 * terminal"). Prices and trades between two answers are live already (livePoll.ts, tapeStore.ts). The last answer stays
 * up while the next is on its way or does not come.
 */
export function useDesk<T>(page: "terminal" | "whales"): { data: T | null; failed: boolean } {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    let on = true;
    let asking = false;
    let due = 0;
    const ask = async () => {
      if (asking || document.visibilityState !== "visible" || Date.now() < due) return;
      asking = true;
      try {
        const res = await fetch(`/swarm/api/hub/desk/${page}`, { signal: AbortSignal.timeout(65_000) });
        // no member any more, or signed out in another tab: this address shows what Swarm is
        if (res.status === 403) return location.reload();
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as T;
        due = Date.now() + EVERY_MS;
        if (on) setState({ data, failed: false });
      } catch {
        due = Date.now() + AGAIN_MS;
        if (on) setState((was) => ({ data: was.data, failed: true }));
      } finally {
        asking = false;
      }
    };
    void ask();
    const t = setInterval(ask, 5_000);
    document.addEventListener("visibilitychange", ask);
    return () => {
      on = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [page]);
  return state;
}

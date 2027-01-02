"use client";

import { useEffect, useState } from "react";
import { ask } from "@/lib/hub/deskAsk";

export type Answer<T> = { data: T | null; failed: boolean };
/** The first answer is the kept one, handed out at once: what was asked for it is there a moment later. */
const FIRST_MS = 4_000;
const AGAIN_MS = 20_000;
/** With nothing on the screen yet, the second try comes sooner. */
const SOON_MS = 3_000;

/** What our server has at `url`, asked for again after `every` while a tile shows it and the page is looked at. It says which
 * answer it has, and gets the next one only when there is one (lib/hub/sameAnswer.ts); the last stays up when none comes. */
export function useAnswer<T>(url: string, on: boolean, every: (data: T) => number): Answer<T> {
  const [state, setState] = useState<Answer<T>>({ data: null, failed: false });
  useEffect(() => {
    if (!on) return;
    let here = true;
    let asking = false;
    let due = 0;
    let bad = 0;
    let mark = "";
    let last: T | null = null;
    const go = async () => {
      if (asking || document.visibilityState !== "visible" || Date.now() < due) return;
      asking = true;
      try {
        const res = await ask(url, { headers: mark ? { "X-Have": mark } : {}, signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(String(res.status));
        const first = last === null;
        if (res.status !== 204) {
          const data = (await res.json()) as T;
          last = data;
          mark = res.headers.get("X-Mark") ?? "";
          if (here) setState({ data, failed: false });
        } else if (bad && here) setState((was) => ({ data: was.data, failed: false }));
        bad = 0;
        due = Date.now() + (first ? FIRST_MS : every(last!));
      } catch {
        bad++;
        due = Date.now() + (last === null && bad === 1 ? SOON_MS : AGAIN_MS * Math.min(9, bad));
        if (here) setState((was) => ({ data: was.data, failed: true }));
      } finally {
        asking = false;
      }
    };
    void go();
    const t = setInterval(go, 1_000);
    document.addEventListener("visibilitychange", go);
    // the signal is back: the tries that failed without it don't count
    const back = () => {
      due = bad = 0;
      void go();
    };
    addEventListener("online", back);
    return () => {
      here = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", go);
      removeEventListener("online", back);
    };
  }, [url, on, every]);
  return state;
}

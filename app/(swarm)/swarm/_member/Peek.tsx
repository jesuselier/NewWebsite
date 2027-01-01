"use client";

import { Suspense, lazy, useEffect, useState } from "react";
import type { Spot } from "@/lib/hub/peek";
import type { TermView } from "@/lib/hub/terminal";
import type { WhaleView } from "@/lib/hub/whales";

export type PeekDesk = { view: TermView; whales: WhaleView };
export type At = Spot & { id: number };

/** The mouse rests this long on a subnet first; the next one down the list comes sooner. */
const REST_MS = 320;
const NEXT_MS = 80;
/** A phone's layout has no room beside a list, and a tap opens the whole window there. */
const FROM_W = 900;
// a card that didn't load is a card less, not a broken page
const Card = lazy(() => import("./PeekCard").catch(() => ({ default: () => null })));

/** Where an element with data-peek stands: its row, the card or tile that holds its list, and where the longest name there ends. */
function spotOf(el: HTMLElement): Spot {
  const box = (x: Element) => {
    const { left, top, right, bottom } = x.getBoundingClientRect();
    return { left, top, right, bottom };
  };
  const list = el.closest(".tm-tile") ?? el.closest("section") ?? el;
  const end = Math.max(...[...list.querySelectorAll("[data-peek]")].map((x) => x.getBoundingClientRect().right));
  return { n: Number(el.dataset.peek), row: box(el.closest("li, tr") ?? el), list: box(list), end };
}

/**
 * The quick look (Jesus, Dec 30, 2026): the mouse rests on a subnet in any list, and a card beside the list shows its
 * candles, its changes, its whales and what its score goes by. Any element with data-peek={n} has one; this one component
 * hears the whole page. The big tables (Scores, All subnets, the screener) have none: their rows say all of it, and there
 * is no place for a card but over them. It is the mouse's only, and an extra: a click opens all of it in the window, for everyone. The card
 * takes no clicks, and is gone at once when the mouse leaves, a key or a button is pressed or the page scrolls. `desk`: the
 * Terminal's numbers, where a page has them; without, they are asked for at the first subnet the mouse touches.
 */
export default function Peek({ desk }: { desk?: PeekDesk }) {
  const [armed, setArmed] = useState(false);
  const [at, setAt] = useState<At | null>(null);
  useEffect(() => {
    let on: Element | null = null;
    let up = false;
    let id = 0;
    let still = "";
    let t: ReturnType<typeof setTimeout> | undefined;
    const hide = () => {
      clearTimeout(t);
      if (up) setAt(null);
      up = false;
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      // it came under a mouse that did not move (a tile was let go there, a click changed the list): nobody pointed at it
      if (still === `${e.clientX} ${e.clientY}`) {
        on = null;
        return;
      }
      const el = (e.target as Element).closest<HTMLElement>("[data-peek]");
      if (el === on) return;
      on = el;
      // the one on the chart is on the screen already
      if (!el || e.buttons || innerWidth < FROM_W || el.closest("[aria-current]")) return hide();
      setArmed(true);
      clearTimeout(t);
      t = setTimeout(() => {
        if (!el.isConnected) return hide();
        up = true;
        setAt({ ...spotOf(el), id: ++id });
      }, up ? NEXT_MS : REST_MS);
    };
    const put = (e: PointerEvent) => {
      still = `${e.clientX} ${e.clientY}`;
    };
    const left = () => {
      on = null;
      hide();
    };
    document.addEventListener("pointerover", over, { passive: true });
    document.documentElement.addEventListener("pointerleave", left);
    addEventListener("pointerdown", hide, { capture: true, passive: true });
    addEventListener("pointerup", put, { capture: true, passive: true });
    addEventListener("keydown", hide, true);
    addEventListener("scroll", hide, { capture: true, passive: true });
    addEventListener("blur", left);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerover", over);
      document.documentElement.removeEventListener("pointerleave", left);
      removeEventListener("pointerdown", hide, true);
      removeEventListener("pointerup", put, true);
      removeEventListener("keydown", hide, true);
      removeEventListener("scroll", hide, true);
      removeEventListener("blur", left);
    };
  }, []);
  return armed ? <Suspense><Card at={at} desk={desk} /></Suspense> : null;
}

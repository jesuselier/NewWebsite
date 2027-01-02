"use client";

import { useEffect, useSyncExternalStore } from "react";
import { hasLine, onLine, tryLine } from "./line";

/**
 * A phone without a signal (Jan 2, 2027). A tap that led to another page took the one on the screen away, and the browser's
 * own "no connection" page stood there until it was loaded again by hand. Now the page stays, with everything it shows, says
 * why in two words, and goes on by itself when the signal is back.
 */
export default function NoLine() {
  const on = useSyncExternalStore(onLine, hasLine, () => true);
  useEffect(() => {
    if (on) return;
    const hold = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      // what a row or a button does on the page itself it still does: its own answer came first
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.download || !/^https?:$/.test(a.protocol) || (a.target && a.target !== "_self")) return;
      if (a.hash && a.origin === location.origin && a.pathname === location.pathname) return;
      e.preventDefault();
      // back already: then the tap goes where it was meant to
      void tryLine().then((got) => got && location.assign(a.href));
    };
    addEventListener("click", hold);
    return () => removeEventListener("click", hold);
  }, [on]);
  return on ? null : <p className="no-line" role="status">No connection</p>;
}

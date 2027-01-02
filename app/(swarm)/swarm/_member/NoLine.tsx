"use client";

import { useEffect, useSyncExternalStore } from "react";

const watch = (tell: () => void) => {
  addEventListener("online", tell);
  addEventListener("offline", tell);
  return () => {
    removeEventListener("online", tell);
    removeEventListener("offline", tell);
  };
};

/**
 * A phone without a signal (Jan 2, 2027). A tap that led to another page took the one on the screen away, and the browser's
 * own "no connection" page stood there until it was loaded again by hand. Now the page stays, with everything it shows, says
 * why in two words, and goes on by itself when the signal is back.
 */
export default function NoLine() {
  const on = useSyncExternalStore(watch, () => navigator.onLine, () => true);
  useEffect(() => {
    if (on) return;
    const hold = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.download || !/^https?:$/.test(a.protocol) || (a.target && a.target !== "_self")) return;
      if (a.hash && a.origin === location.origin && a.pathname === location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      // a computer can be wrong about it: then the tap goes where it was meant to
      fetch("/brand/swarm/icons/favicon-32.png", { method: "HEAD", cache: "no-store" }).then(() => location.assign(a.href), () => undefined);
    };
    addEventListener("click", hold, true);
    return () => removeEventListener("click", hold, true);
  }, [on]);
  return on ? null : <p className="no-line" role="status">No connection</p>;
}

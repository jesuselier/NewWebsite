"use client";

import { useEffect } from "react";

/** Only the page's first seconds: a later hydration (a slow phone) never moves a page the reader has had time to use. */
export const LAND_MS = 5_000;

/**
 * Landing on the Bittensor section from a link (joinswarm.ai/tao redirects to /#bittensor; a panel's own anchor such as
 * /#taobtc or /#staking too). The browser starts its smooth scroll to the fragment at first paint and ends it where the
 * target was then, but the panels above it settle 12 to 31 px shorter once the page runs, so on a desktop the section
 * ended 44 px too high or up to 163 px too low (Dec 14, 2026 B2 review: #bittensor at -28 px at 1440) and the
 * Deregistration watch's head 124 px under the jump bar (B1 review). Once the page runs, again when its fonts are in, and
 * again two frames after the load event, the target goes to its scroll margin at once (no animation left running); from
 * there the browser's scroll anchoring holds it while anything above settles. Never after the reader has scrolled,
 * clicked or pressed a key, never after LAND_MS, and never for an anchor outside the Bittensor section (nothing above it
 * changes). A fragment that is not valid percent-encoding is left to the browser. Renders nothing.
 */
export default function HashLanding() {
  useEffect(() => {
    let id = "";
    try {
      id = location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1)) : "";
    } catch {
      return;
    }
    const el = id ? document.getElementById(id) : null;
    if (!el || !el.closest("#bittensor")) return;
    let touched = false;
    const stop = () => {
      touched = true;
    };
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    for (const e of events) addEventListener(e, stop, { passive: true });
    const land = () => {
      if (touched || performance.now() > LAND_MS) return;
      const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      if (Math.abs(el.getBoundingClientRect().top - margin) > 1) el.scrollIntoView({ behavior: "instant", block: "start" });
    };
    land();
    let raf = 0;
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) raf = requestAnimationFrame(land);
    });
    // two frames after the load event: the last layout change the page makes on its own
    const afterLoad = () => {
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(land);
      });
    };
    if (document.readyState === "complete") afterLoad();
    else addEventListener("load", afterLoad, { once: true });
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      removeEventListener("load", afterLoad);
      for (const e of events) removeEventListener(e, stop);
    };
  }, []);
  return null;
}

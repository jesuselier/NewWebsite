"use client";

import { useEffect } from "react";
import { BTC_ANCHOR, BTC_ANCHORS, setTaoView } from "./taoViewStore";

/** Only the page's first seconds: a later hydration (a slow phone) never moves a page the reader has had time to use. */
export const LAND_MS = 5_000;

/**
 * Anchors of Bittensor panels that left the hub, and the panel a shared link to one now opens. TAO vs BTC was a panel
 * of its own (Dec 14, 2026) until it became TAO price's BTC view (Dec 16, 2026), and the TAO perp panel was live (Dec 14,
 * 2026) until it was removed (Dec 15, 2026), its links opening TAO vs BTC: links to both anchors may be out there. They
 * open TAO price on its BTC view (taoViewStore.ts BTC_ANCHORS), and the address bar then names that view (#taobtc). The Whale
 * tracker's old anchors (whales, longshort) were never inside this section and still open the page at its top.
 */
export const MOVED_ANCHORS: ReadonlyMap<string, string> = new Map([
  ["taobtc", "tao"],
  ["taoperp", "tao"],
]);

/**
 * Landing on the Bittensor section from a link (joinswarm.ai/tao redirects to /#bittensor; a panel's own anchor such as
 * /#tao or /#staking too). The browser starts its smooth scroll to the fragment at first paint and ends it where the
 * target was then, but the panels above it settle 12 to 31 px shorter once the page runs, so on a desktop the section
 * ended 44 px too high or up to 163 px too low (Dec 14, 2026 B2 review: #bittensor at -28 px at 1440) and the
 * Deregistration watch's head 124 px under the jump bar (B1 review). Once the page runs, again when its fonts are in, and
 * again two frames after the load event, the target goes to its scroll margin at once (no animation left running); from
 * there the browser's scroll anchoring holds it while anything above settles. Never after the reader has scrolled,
 * clicked or pressed a key, never after LAND_MS, and never for an anchor outside the Bittensor section (nothing above it
 * changes). A retired panel's anchor (MOVED_ANCHORS) lands on the panel that took its place, the same way, and an old
 * TAO vs BTC or TAO perp anchor shows TAO price's BTC view first. A fragment that is not valid percent-encoding is left
 * to the browser. Renders nothing.
 */
export default function HashLanding() {
  useEffect(() => {
    let id = "";
    try {
      id = location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1)) : "";
    } catch {
      return;
    }
    const asked = id;
    const moved = MOVED_ANCHORS.get(asked);
    if (moved && document.getElementById(moved)) id = moved;
    const el = id ? document.getElementById(id) : null;
    if (!el || !el.closest("#bittensor")) return;
    // an old TAO vs BTC or TAO perp anchor: TAO price's BTC view, set before landing, so the landing measures the panel
    // as it will be read
    const btc = id !== asked && BTC_ANCHORS.includes(asked);
    if (btc) setTaoView("btc");
    // A retired anchor: the address names what is shown, the panel or (TAO price's BTC view) #taobtc, so a reload or a
    // copied link opens it too, and only while the page still lands (it never names a panel it did not open). A task
    // later, not now: this effect runs before the app router's own (children first), which is what makes a native
    // replaceState part of Next's router; called now, the router's next update (HubClient's first refresh of an old
    // copy, about 2.5 s in) wrote the old anchor back.
    const address = btc ? BTC_ANCHOR : id;
    let rename = 0;
    if (address !== asked && performance.now() <= LAND_MS) rename = window.setTimeout(() => history.replaceState(null, "", `#${address}`), 0);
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
      clearTimeout(rename);
      cancelAnimationFrame(raf);
      removeEventListener("load", afterLoad);
      for (const e of events) removeEventListener(e, stop);
    };
  }, []);
  return null;
}

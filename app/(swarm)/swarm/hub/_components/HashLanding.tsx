"use client";

import { useEffect, useState } from "react";
import { BTC_ANCHOR, BTC_ANCHORS, setTaoView } from "./taoViewStore";

/** Only the page's first seconds: a later hydration (a slow phone) never moves a page the reader has had time to use. */
export const LAND_MS = 5_000;

/**
 * Anchors of Bittensor panels that left the hub, and the panel a shared link to one now opens. TAO vs BTC was a panel
 * of its own (Dec 14, 2026) until it became TAO price's BTC view (Dec 16, 2026), and the TAO perp panel was live (Dec 14,
 * 2026) until it was removed (Dec 15, 2026), its links opening TAO vs BTC: links to both anchors may be out there. They
 * open TAO price on its BTC view (taoViewStore.ts BTC_ANCHORS), and the address bar then names that view (#taobtc). Both
 * ids stay on the page as empty boxes at TAO price's top (charts/TaoView.tsx TaoShell, PanelShell `aliases`), so the
 * browser lands such a link there by itself, with or without JavaScript. The Whale tracker's old anchors (whales,
 * longshort) were never inside this section and still open the page at its top.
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
 * clicked or pressed a key, never after LAND_MS, and never for an anchor outside the Bittensor section, the Trending
 * subnets panel right above it (/#trending, the sidebar's shortcut, Dec 21, 2026: the crypto heatmap above it settles
 * too, and the link ended about 250 px low at 700 px; its old #sentiment-btc the same way) and the two sections under it
 * (/#attention and /#exchanges, Dec 21, 2026: with the whole Bittensor section settling above them, The Attention Cycle's
 * link ended 420 px low on a desktop and 730 px low on a phone). A retired panel's anchor
 * (MOVED_ANCHORS) lands on the panel that took its place, the same way, and an old TAO vs BTC or TAO perp anchor shows TAO price's BTC view first, when the panel offers it (`btc`: BTC's closes are in,
 * the switch's BTC option enabled; else TAO price in USD, and the address names #tao). A page that runs after LAND_MS
 * (a slow phone; the fix review of Dec 16, 2026 saw 7 s at 6x CPU throttling) never moves: the browser has landed the
 * link on its own (every anchor here is an element, the retired ones TAO price's aliases), so the view and the address
 * follow it only while the reader is still there, the panel's top on screen, and never once the reader has moved on.
 * A fragment that is not valid percent-encoding is left to the browser. Renders nothing.
 */
export default function HashLanding({ btc }: { btc: boolean }) {
  // the page as it was served: a later refresh of the page's data never lands it again
  const [offered] = useState(btc);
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
    if (!el || !el.closest("#bittensor, #trending, #attention, #exchanges")) return;
    // still landing: the page's first seconds, or later with the panel's top on screen (where the browser put it)
    const top = el.getBoundingClientRect().top;
    const here = performance.now() <= LAND_MS || (top >= 0 && top < innerHeight);
    // an old TAO vs BTC or TAO perp anchor: TAO price's BTC view when the panel offers it, set before landing, so the
    // landing measures the panel as it will be read; the view and the address follow the link only while it still lands
    const btc = here && offered && id !== asked && BTC_ANCHORS.includes(asked);
    if (btc) setTaoView("btc");
    // A retired anchor: the address names what is shown, the panel or (TAO price's BTC view) #taobtc, so a reload or a
    // copied link opens it too, and only while the page still lands (it never names a view it did not open). A task
    // later, not now: this effect runs before the app router's own (children first), which is what makes a native
    // replaceState part of Next's router; called now, the router's next update (HubClient's first refresh of an old
    // copy, about 2.5 s in) wrote the old anchor back.
    const address = btc ? BTC_ANCHOR : id;
    let rename = 0;
    if (address !== asked && here) rename = window.setTimeout(() => history.replaceState(null, "", `#${address}`), 0);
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
  }, [offered]);
  return null;
}

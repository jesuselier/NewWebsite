"use client";

import { useEffect } from "react";

/** The engine's file (public/swarm/tier-list/engine.js); a changed file gets a new number, so no browser runs an old one. */
const ENGINE = "/swarm/tier-list/engine.js?v=1";

/**
 * Loads the tier list's engine once React has taken over the page: it writes into the page's own HTML (the coins, the
 * tiers, the tray), which React must have finished reading by then. Draws nothing.
 */
export default function TierListLife() {
  useEffect(() => {
    if (document.querySelector(`script[src="${ENGINE}"]`)) return;
    const s = document.createElement("script");
    s.src = ENGINE;
    document.body.appendChild(s);
  }, []);
  return null;
}

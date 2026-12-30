"use client";

import { useEffect } from "react";
import { STILL_KEY } from "@/lib/hub/deskAsk";
import { useLiveKnown, useStill } from "../hub/_components/liveData";
import "./still.css";

/**
 * One line under a page's bar while Bittensor makes no blocks (Dec 30, 2026: it stood still from 06:22 UTC on, and the pages
 * showed that block's subnet prices, at TAO's dollar price of the moment, as today's). It comes and goes by itself, and only
 * where a page shows live subnet prices. It is true too when it is only us the blocks don't reach.
 */
export default function Still() {
  const since = useStill();
  const known = useLiveKnown();
  const still = since !== null;
  // its room (StillRoom.tsx) is there before it is, and goes with it; without an answer, after a while
  useEffect(() => {
    const html = document.documentElement;
    const clear = () => delete html.dataset.still;
    if (!known) {
      const t = setTimeout(clear, 10_000);
      return () => clearTimeout(t);
    }
    if (still) html.dataset.still = "";
    else clear();
    try {
      if (still) localStorage.setItem(STILL_KEY, String(Date.now()));
      else localStorage.removeItem(STILL_KEY);
    } catch {
      // private mode: the next page finds out by itself
    }
  }, [known, still]);
  if (since === null) return null;
  const at = new Date(since).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).replaceAll(" ", "\u00a0");
  return <p className="still" role="status"><b>Subnet prices are from {at}{"\u00a0"}ET.</b> No newer Bittensor block has come in.</p>;
}

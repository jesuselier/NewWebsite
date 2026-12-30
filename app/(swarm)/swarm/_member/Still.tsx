"use client";

import { useStill } from "../hub/_components/liveData";
import "./still.css";

/**
 * One line under a page's bar while Bittensor makes no blocks (Dec 30, 2026: it stood still from 06:22 UTC on, and the pages
 * showed that block's subnet prices, at TAO's dollar price of the moment, as today's). It comes and goes by itself, and only
 * where a page shows live subnet prices. It is true too when it is only us the blocks don't reach.
 */
export default function Still() {
  const since = useStill();
  if (since === null) return null;
  const at = new Date(since).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }).replaceAll(" ", "\u00a0");
  return <p className="still" role="status"><b>Subnet prices are from {at}{"\u00a0"}ET.</b> No newer Bittensor block has come in.</p>;
}

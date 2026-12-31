"use client";

import { useEffect, useRef, useState } from "react";
import { usdPrice } from "@/lib/hub/format";
import { LIVE_PATH, LIVE_TIMEOUT_MS, parseLiveWire } from "@/lib/hub/live";
import { priceText } from "@/lib/hub/subnetView";
import type { TermRow, TermView } from "@/lib/hub/terminal";
import { bringLive } from "../../hub/_components/livePoll";
import { useNows } from "./live";

const BEHIND_MS = 60_000;
/** What the page is called by itself (m/[pass]/(desk)/terminal). */
const OWN = "Terminal | Swarm";

/**
 * What is on the chart and its price now, in the browser's own tab (Dec 30, 2026): "Chutes $8.64 | Swarm". Nothing is drawn.
 * While another tab is looked at the Terminal's own line to the chain is closed (tapeStore.ts), so the price is asked for
 * here once a minute; when that fails the tab says the name alone, never an old price. `row`: null for TAO.
 */
export default function TabTitle({ view, row }: { view: TermView; row: TermRow | null }) {
  const { usd, unit, live } = useNows(view);
  const [lost, setLost] = useState(false);
  const px = row ? live(row).px : usd;
  const price = px === null || lost ? null : !row ? usdPrice(px) : unit === "usd" ? (usd === null ? null : usdPrice(px * usd)) : priceText(px, "tao");
  const words = `${row?.name ?? "TAO"}${price === null ? "" : ` ${price}`} | Swarm`;

  // gone, the page's own name is back, unless another page has said its name by now (Analytics, the Terminal's other side)
  const said = useRef("");
  useEffect(() => {
    // come by a tab, the page has no name yet
    const was = document.title || OWN;
    return () => {
      if (document.title === said.current) document.title = was;
    };
  }, []);
  useEffect(() => {
    document.title = said.current = words;
    // back from Analytics, Next writes the page's own name a moment after this
    const eye = new MutationObserver(() => {
      if (document.title === OWN) document.title = words;
    });
    eye.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => eye.disconnect();
  }, [words]);

  useEffect(() => {
    let on = true;
    const ask = async () => {
      if (document.visibilityState === "visible") return;
      const next = await fetch(LIVE_PATH, { cache: "reload", signal: AbortSignal.timeout(LIVE_TIMEOUT_MS) }).then(async (r) => (r.ok ? parseLiveWire(await r.json()) : null)).catch(() => null);
      if (!on) return;
      if (next) bringLive(next);
      setLost(!next?.bt || !next.hl);
    };
    const back = () => document.visibilityState === "visible" && setLost(false);
    const t = setInterval(ask, BEHIND_MS);
    document.addEventListener("visibilitychange", back);
    return () => {
      on = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);
  return null;
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { GAMMA_EVERY_S, GAMMA_PATH, newerView, type GammaView } from "@/lib/hub/gamma";
import GammaDays from "./GammaDays";
import GammaHero from "./GammaHero";
import GammaSubnets from "./GammaSubnets";

/**
 * The page's numbers. The server's HTML carries them whole (the saved page's, read by crawlers and without JavaScript);
 * the open page then asks our own endpoint for newer ones, once at the start and again GAMMA_EVERY_S after each answer
 * while the tab is visible, and swaps all three parts at once, so they always add up. An answer that fails, is older or
 * is not whole changes nothing. A total that rises while the page is open is a new purchase and counts one in `buys`,
 * which sends the art's wave; the first answer only brings the saved page up to now, so it never does.
 */
export default function GammaBoard({ init, children }: { init: GammaView; children: ReactNode }) {
  const [view, setView] = useState(init);
  const [buys, setBuys] = useState(0);
  const shown = useRef(init);
  useEffect(() => {
    const every = GAMMA_EVERY_S * 1000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asked = -Infinity;
    let busy = false;
    let heard = false;
    const ctl = new AbortController();
    const plan = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible" || busy || ctl.signal.aborted) return;
      timer = setTimeout(ask, Math.max(0, asked + every - performance.now()));
    };
    const ask = async () => {
      busy = true;
      asked = performance.now();
      try {
        const res = await fetch(GAMMA_PATH, { signal: ctl.signal, credentials: "omit" });
        const next = res.ok ? newerView(await res.json(), shown.current) : null;
        const first = !heard;
        heard ||= res.ok;
        if (next && !ctl.signal.aborted) {
          if (!first && next.bought > shown.current.bought) setBuys((n) => n + 1);
          shown.current = next;
          setView(next);
        }
      } catch {
        // the numbers shown stay
      }
      busy = false;
      plan();
    };
    document.addEventListener("visibilitychange", plan);
    plan();
    return () => {
      ctl.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", plan);
    };
  }, []);
  return (
    <>
      <GammaHero view={view} buys={buys} />
      <div className="ga-wrap">
        <p className="ga-what">Gamma is prepaid credit for a subnet&rsquo;s services. Each $1 is made by burning $1 of that subnet&rsquo;s token.</p>
        <div className="ga-grid">
          <GammaDays bars={view.bars} names={view.names} />
          <GammaSubnets rows={view.rows} />
        </div>
        {children}
      </div>
    </>
  );
}

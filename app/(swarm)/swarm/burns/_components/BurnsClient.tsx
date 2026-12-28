"use client";

import { useEffect, useState } from "react";
import { withCampaign } from "@/lib/hub/links";
import { growIn } from "../../hub/_components/growIn";
import BurnRate from "./BurnRate";
import { BurnsCtx, BurnsStore, startChain, type BurnsInit } from "./burnsStore";
import ByDay from "./ByDay";
import BySubnet from "./BySubnet";
import Hero from "./Hero";
import Ledger from "./Ledger";
import PoolGain from "./PoolGain";
import Sources from "./Sources";
import VideoPanel from "./VideoPanel";

/**
 * The burns page's numbers, from the hero to the ledger, with Jesus's video first under the fire: one store (burnsStore.ts) made once from the server's
 * data (`init`, the only thing that crosses from the server), then moved by the chain after hydration (startChain).
 * Every panel renders the same on the server and in the browser's first render, so the HTML carries the head entry's
 * numbers for readers without JavaScript.
 * Also the page's small behaviours, as the hub's HubClient has them: the gold hand-off (html[data-cta] is "in" while
 * the closing CTA's gold button is on screen, so the bar's Join Swarm turns to the outline style), the CTA ring's one lap,
 * and the campaign and affiliate parameters on the Join Swarm links.
 */
export default function BurnsClient({ init }: { init: BurnsInit }) {
  const [store] = useState(() => new BurnsStore(init));

  // the chain: the socket, the pools, the price and the day rows; the alpha only while its list shows near the view (a
  // hidden list never intersects), the ledger's older blocks once its panel is near
  useEffect(() => {
    const chain = startChain(store);
    const ios: IntersectionObserver[] = [];
    const watch = (selector: string, near: (v: boolean) => void) => {
      const el = document.querySelector(selector);
      if (!el || typeof IntersectionObserver === "undefined") return;
      const io = new IntersectionObserver((e) => near(e[e.length - 1].isIntersecting), { rootMargin: "100% 0px" });
      io.observe(el);
      ios.push(io);
    };
    watch(".bs-alpha", chain.alphaNear);
    watch(".bs-gain", chain.gainNear);
    watch(".bs-ledger", chain.ledgerNear);
    return () => {
      for (const io of ios) io.disconnect();
      chain.stop();
    };
  }, [store]);

  useEffect(() => growIn(".split-bar, .dc-plot, .sn-list"), []);

  useEffect(() => {
    const html = document.documentElement;
    const cleanups: (() => void)[] = [];
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const buttons = [...document.querySelectorAll<HTMLElement>(".cta-btn")];
    const seen = new Set<Element>();
    const play = (b: HTMLElement) => {
      if (reduce) return;
      b.classList.remove("ring-run", "ring-done");
      void b.offsetWidth;
      b.classList.add("ring-run");
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const b = e.target as HTMLElement;
          if (e.isIntersecting) seen.add(b);
          else seen.delete(b);
          if (!e.isIntersecting) b.classList.remove("ring-run", "ring-done");
          else if (e.intersectionRatio >= 0.6 && !b.classList.contains("ring-run") && !b.classList.contains("ring-done")) play(b);
        }
        html.dataset.cta = seen.size ? "in" : "out";
      },
      { rootMargin: "-64px 0px 0px 0px", threshold: [0, 0.6] },
    );
    for (const b of buttons) {
      io.observe(b);
      const done = (e: AnimationEvent) => {
        if (e.animationName === "ring-h") b.classList.replace("ring-run", "ring-done");
      };
      const again = () => {
        if (b.classList.contains("ring-done")) play(b);
      };
      b.addEventListener("animationend", done);
      b.addEventListener("mouseenter", again);
      b.addEventListener("focus", again);
      cleanups.push(() => {
        b.removeEventListener("animationend", done);
        b.removeEventListener("mouseenter", again);
        b.removeEventListener("focus", again);
      });
    }
    cleanups.push(() => io.disconnect());
    if (location.search) {
      for (const a of document.querySelectorAll<HTMLAnchorElement>("a[data-join]")) {
        const href = a.getAttribute("href") || "";
        if (href.startsWith("/")) a.setAttribute("href", withCampaign(href, location.search));
      }
    }
    return () => cleanups.forEach((f) => f());
  }, []);

  return (
    <BurnsCtx.Provider value={store}>
      <Hero />
      {/* the fire's light on the page under it (burns.css) */}
      <div className="bh-spill" aria-hidden="true" />
      <div className="bs-wrap">
        <div className="bs-grid">
          <VideoPanel />
          <BurnRate />
          <ByDay />
          <BySubnet />
          <PoolGain />
          <Sources />
          <Ledger />
        </div>
      </div>
    </BurnsCtx.Provider>
  );
}

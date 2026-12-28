"use client";

import { useEffect } from "react";
import { withCampaign } from "@/lib/hub/links";
import { startLivePoll } from "../../hub/_components/livePoll";

/**
 * The subnet pages' small behaviours, as the gamma page's (GammaPageLife.tsx): the gold hand-off between the bar's Join
 * Swarm and the closing one, the campaign parameters on both, and (a subnet's own page) the hub's live prices. Draws
 * nothing.
 */
export default function SubnetLife({ live }: { live?: boolean }) {
  useEffect(() => (live ? startLivePoll() : undefined), [live]);
  useEffect(() => {
    const html = document.documentElement;
    const seen = new Set<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) seen.add(e.target);
          else seen.delete(e.target);
        }
        html.dataset.cta = seen.size ? "in" : "out";
      },
      { rootMargin: "-64px 0px 0px 0px" },
    );
    for (const b of document.querySelectorAll(".cta-btn")) io.observe(b);
    if (location.search) {
      for (const a of document.querySelectorAll<HTMLAnchorElement>("a[data-join]")) {
        const href = a.getAttribute("href") || "";
        if (href.startsWith("/")) a.setAttribute("href", withCampaign(href, location.search));
      }
    }
    return () => io.disconnect();
  }, []);
  return null;
}

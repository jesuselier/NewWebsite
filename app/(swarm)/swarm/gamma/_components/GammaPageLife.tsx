"use client";

import { useEffect } from "react";
import { withCampaign } from "@/lib/hub/links";
import { growIn } from "../../hub/_components/growIn";

/**
 * The page's small behaviours, as the hub's HubClient and the burns page's BurnsClient have them: the gold hand-off
 * (html[data-cta] is "in" while the closing CTA's gold button is on screen, so the bar's Join Swarm turns to the outline
 * style), the campaign and affiliate parameters on the Join Swarm links, and the bars that grow in as they come into
 * view. Draws nothing.
 */
export default function GammaPageLife() {
  useEffect(() => growIn(".gd-plot, .gs tbody tr"), []);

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

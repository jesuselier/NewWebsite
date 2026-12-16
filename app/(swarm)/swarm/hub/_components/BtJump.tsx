"use client";

import { useEffect, useRef } from "react";

/**
 * The Bittensor section's groups, in page order: each chip's target is its group's first panel (Dec 16, 2026, Jesus's
 * order). News, the announcements, first when they show; Price, TAO price with its USD and BTC views; Subnets, the
 * Subnet heatmap, with the Subnet screener and Sum of subnet prices right under it; Supply, Supply and halving, then
 * Stake flow, Subnet shorts, Staking and the other subnet panels; DCA, TAO DCA, the section's last panel. Five at most:
 * Staking lost its chip when it moved down among the chain's panels, and DCA, from the top to the end of the section,
 * took it.
 */
export const BT_GROUPS = [
  { id: "announcements", label: "News" },
  { id: "tao", label: "Price" },
  { id: "subnet-heatmap", label: "Subnets" },
  { id: "supply", label: "Supply" },
  { id: "dca", label: "DCA" },
] as const;

/** Where a group counts as reached: its first panel's top at or above this many px (HubClient's own rule). */
const SPY_TOP = 140;

/**
 * The Bittensor jump bar (Dec 14, 2026, PLAN 6.2): one word links to the section's groups, sticky under the phone top
 * bar (at the top from 1,024 px) while the section is in view. A chip shows only when its panel is on the page
 * (`present`, from BittensorSection: News only with the announcements). Its own spy (data-bt-jump on the chips, never the
 * Sidebar's spy attribute, which HubClient collects for the section highlight): the current group is the last whose
 * first panel's top is at or above 140 px, marked aria-current="true" (text colour and an underline,
 * charts-bittensor.css). No data.
 *
 * A shared link straight to a Bittensor panel (/#staking) is landed again by HashLanding.tsx, which BittensorSection
 * mounts once for the whole section.
 */
export default function BtJump({ present }: { present: readonly string[] }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const chips = [...nav.querySelectorAll<HTMLAnchorElement>("a[data-bt-jump]")];
    let raf = 0;
    const spy = () => {
      raf = 0;
      let current = "";
      for (const a of chips) {
        const el = document.getElementById(a.dataset.btJump || "");
        if (!el) continue;
        if (el.getBoundingClientRect().top <= SPY_TOP) current = a.dataset.btJump || "";
      }
      for (const a of chips) {
        if (a.dataset.btJump === current) a.setAttribute("aria-current", "true");
        else a.removeAttribute("aria-current");
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(spy);
    };
    spy();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  // the chips in page order
  const items = BT_GROUPS.filter((g) => present.includes(g.id));
  return (
    <nav className="bt-jump" aria-label="Bittensor" ref={ref}>
      {items.map((c) => (
        <a key={c.id} href={`#${c.id}`} data-bt-jump={c.id}>
          {c.label}
        </a>
      ))}
    </nav>
  );
}

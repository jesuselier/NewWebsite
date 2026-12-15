"use client";

import { useEffect, useRef } from "react";

/** The Bittensor section's groups, in page order: each chip's target is its group's first panel. */
export const BT_GROUPS = [
  { id: "tao", label: "Price" },
  { id: "supply", label: "Supply" },
  { id: "staking", label: "Staking" },
  { id: "sumprices", label: "Subnets" },
] as const;

/**
 * Chips for one panel inside a group (Bittensor announcements, Dec 15, 2026: News, after TAO price in the Price group),
 * each placed after the group chip it sits in. Such a chip is current only while its panel is under the spy line; the
 * panels after it are its group's again.
 */
export const BT_SINGLES = [{ id: "announcements", label: "News", after: "tao" }] as const;

/** Where a group counts as reached: its first panel's top at or above this many px (HubClient's own rule). */
const SPY_TOP = 140;

/**
 * The Bittensor jump bar (Dec 14, 2026, PLAN 6.2): one word links to the section's groups, and to a single panel among
 * them (BT_SINGLES: News, Dec 15, 2026), sticky under the phone top bar (at the top from 1,024 px) while the section is
 * in view. A chip shows only when its panel is on the page (`present`, from BittensorSection; a single panel's chip
 * `singles`). Its own spy (data-bt-jump on the chips, never the Sidebar's spy attribute, which HubClient collects for
 * the section highlight): the current group is the last whose first panel's top is at or above 140 px, or a single
 * panel's chip while that panel is across the 140 px line, marked aria-current="true" (text colour and an underline,
 * charts-bittensor.css). No data.
 *
 * A shared link straight to a Bittensor panel (/#staking) is landed again by HashLanding.tsx, which BittensorSection
 * mounts once for the whole section.
 */
export default function BtJump({ present, singles = [] }: { present: readonly string[]; singles?: readonly string[] }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const chips = [...nav.querySelectorAll<HTMLAnchorElement>("a[data-bt-jump]")];
    let raf = 0;
    const spy = () => {
      raf = 0;
      let current = "";
      let single = "";
      for (const a of chips) {
        const el = document.getElementById(a.dataset.btJump || "");
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (a.dataset.btSingle === undefined) {
          if (r.top <= SPY_TOP) current = a.dataset.btJump || "";
        } else if (r.top <= SPY_TOP && r.bottom > SPY_TOP) single = a.dataset.btJump || "";
      }
      if (single) current = single;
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
  // the group chips in page order, each single panel's chip after its group's
  const items = BT_GROUPS.filter((g) => present.includes(g.id)).flatMap((g) => [
    { id: g.id as string, label: g.label as string, single: false },
    ...BT_SINGLES.filter((s) => s.after === g.id && singles.includes(s.id)).map((s) => ({ id: s.id as string, label: s.label as string, single: true })),
  ]);
  return (
    <nav className="bt-jump" aria-label="Bittensor" ref={ref}>
      {items.map((c) => (
        <a key={c.id} href={`#${c.id}`} data-bt-jump={c.id} data-bt-single={c.single ? "" : undefined}>
          {c.label}
        </a>
      ))}
    </nav>
  );
}

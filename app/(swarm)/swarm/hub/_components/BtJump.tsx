"use client";

import { useEffect, useRef } from "react";

/** The Bittensor section's groups, in page order: each chip's target is its group's first panel. */
export const BT_GROUPS = [
  { id: "tao", label: "Price" },
  { id: "supply", label: "Supply" },
  { id: "staking", label: "Staking" },
  { id: "sumprices", label: "Subnets" },
] as const;

/** Where a group counts as reached: its first panel's top at or above this many px (HubClient's own rule). */
const SPY_TOP = 140;

/**
 * The Bittensor jump bar (Dec 14, 2026, PLAN 6.2): one word links to the section's groups, sticky under the phone top
 * bar (at the top from 1,024 px) while the section is in view. A chip shows only when its panel is on the page
 * (`present`, from BittensorSection). Its own spy (data-bt-jump on the chips, never the Sidebar's spy attribute, which
 * HubClient collects for the section highlight): the current group is the last whose first panel's top is at or above
 * 140 px, marked aria-current="true" (text colour and an underline, charts-bittensor.css). No data.
 *
 * A shared link straight to a Bittensor panel (/#staking) is landed again, at once, after the page's load event and two
 * frames: the browser's own landing runs while hydration still changes the layout above, and with smooth scrolling it
 * stopped short or past (Dec 14, 2026 review: the Deregistration watch's head 124 px under the bar at 1,440 px). Only
 * for a target inside #bittensor, once, and never after the reader has scrolled, touched or pressed a key.
 */
export default function BtJump({ present }: { present: readonly string[] }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let id = "";
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    const el = id ? document.getElementById(id) : null;
    if (!el || !el.closest("#bittensor")) return;
    let raf = 0;
    let moved = false;
    const stop = () => {
      moved = true;
    };
    const land = () => {
      raf = requestAnimationFrame(() => {
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (!moved) el.scrollIntoView({ behavior: "instant", block: "start" });
        });
      });
    };
    const opts = { passive: true, once: true } as const;
    addEventListener("wheel", stop, opts);
    addEventListener("touchstart", stop, opts);
    addEventListener("keydown", stop, { once: true });
    if (document.readyState === "complete") land();
    else addEventListener("load", land, { once: true });
    return () => {
      removeEventListener("load", land);
      removeEventListener("wheel", stop);
      removeEventListener("touchstart", stop);
      removeEventListener("keydown", stop);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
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
        if (el && el.getBoundingClientRect().top <= SPY_TOP) current = a.dataset.btJump || "";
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
  return (
    <nav className="bt-jump" aria-label="Bittensor" ref={ref}>
      {BT_GROUPS.filter((g) => present.includes(g.id)).map((g) => (
        <a key={g.id} href={`#${g.id}`} data-bt-jump={g.id}>
          {g.label}
        </a>
      ))}
    </nav>
  );
}

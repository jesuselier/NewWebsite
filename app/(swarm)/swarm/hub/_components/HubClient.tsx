"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { OLD_COPY_MS, RETRY_AT_MS, UPDATING_FOR_MS } from "@/lib/hub/freshness";
import { withCampaign } from "@/lib/hub/links";
import { tickNow } from "./clock";

/**
 * The page's small behaviours, in one effect set; it renders nothing.
 * - Gold handoff: html[data-cta] is "in" while the bottom CTA's gold button is on screen (the sidebar or top-bar Join
 *   Swarm then turns to the outline style), "out" otherwise.
 * - The CTA ring runs one lap (2.4 s) when its button comes into view, again on hover or focus; nothing loops.
 * - Scrollspy: aria-current on the section link for the section being read.
 * - Data never changes in front of the reader by itself. The page asks the server again (router.refresh(), the same
 *   cached page, no new endpoint) when the reader comes back after a minute away, and, when the CDN served an old copy
 *   (rendered more than 2 minutes ago), at 4, 10, 20, 35 and 60 s while the CDN regenerates it; meanwhile too-old panels
 *   read "Updating", and after 70 s (one clock tick) the usual "Unavailable" if no newer copy came.
 * - Tapping a section link in the phone menu closes the menu.
 * - Campaign and affiliate links: the Join Swarm links to the pitch (/join, a[data-join]) carry the page's own utm_*
 *   and ?a= parameters (withCampaign), which the pitch's checkout passes to Whop as attribution and affiliate code.
 */
export default function HubClient({ renderedAt }: { renderedAt: number }) {
  const router = useRouter();
  const rendered = useRef(renderedAt);
  useEffect(() => {
    rendered.current = renderedAt;
  }, [renderedAt]);

  useEffect(() => {
    const html = document.documentElement;
    const cleanups: (() => void)[] = [];
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Gold handoff and the ring.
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
      { rootMargin: "-56px 0px 0px 0px", threshold: [0, 0.6] },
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

    // Scrollspy: the sections the nav links to (Sidebar's SECTIONS, read from the links' data-spy), in page order.
    const spyIds = [...new Set([...document.querySelectorAll<HTMLElement>("[data-spy]")].map((a) => a.dataset.spy || ""))].filter(Boolean);
    let raf = 0;
    const spy = () => {
      raf = 0;
      let current = "";
      for (const id of spyIds) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 140) current = id;
      }
      for (const a of document.querySelectorAll<HTMLElement>("[data-spy]")) {
        if (a.dataset.spy === current) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(spy);
    };
    spy();
    addEventListener("scroll", onScroll, { passive: true });
    cleanups.push(() => removeEventListener("scroll", onScroll));

    // Campaign and affiliate parameters on the way to the pitch and its checkout.
    if (location.search) {
      for (const a of document.querySelectorAll<HTMLAnchorElement>("a[data-join]")) {
        const href = a.getAttribute("href") || "";
        if (href.startsWith("/")) a.setAttribute("href", withCampaign(href, location.search));
      }
    }

    // Phone menu: a section link closes it.
    const menu = document.getElementById("hub-menu");
    const onMenuClick = (e: Event) => {
      if ((e.target as Element).closest("a[href^='#']") && menu && "hidePopover" in menu) {
        try {
          menu.hidePopover();
        } catch {}
      }
    };
    menu?.addEventListener("click", onMenuClick);
    cleanups.push(() => menu?.removeEventListener("click", onMenuClick));

    // Refresh on return after a minute away.
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt >= 60_000 && Date.now() - rendered.current > 60_000) router.refresh();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && Date.now() - rendered.current > 60_000) router.refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    addEventListener("pageshow", onPageShow);
    cleanups.push(() => {
      document.removeEventListener("visibilitychange", onVisibility);
      removeEventListener("pageshow", onPageShow);
    });

    // One-time self-correction after an old cached copy.
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (Date.now() - rendered.current > OLD_COPY_MS) {
      for (const at of RETRY_AT_MS) {
        timers.push(
          setTimeout(() => {
            if (document.visibilityState === "visible" && Date.now() - rendered.current > OLD_COPY_MS) router.refresh();
          }, at),
        );
      }
      // End of the "Updating" window: panels still too old switch to "Unavailable" now, not at the next 30 s tick.
      timers.push(setTimeout(tickNow, UPDATING_FOR_MS + 50));
    }
    cleanups.push(() => timers.forEach(clearTimeout));

    return () => cleanups.forEach((f) => f());
  }, [router]);

  return null;
}

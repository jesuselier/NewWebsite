"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { RECENT_COPY_MS, REGEN_WAIT_MS, catchingUp, clockSkew as clockSkewOf, nextAskIn, regenerating, sameCopy } from "@/lib/hub/freshness";
import { withCampaign } from "@/lib/hub/links";
import { clockSkew, setClockSkew } from "./clock";
import { startLivePoll } from "./livePoll";

/** A refresh not on screen after this long no longer holds the loop back (a request that never ends). */
const BUSY_MS = 30_000;

/**
 * The page's small behaviours, in one effect set; it renders nothing.
 * - Gold handoff: html[data-cta] is "in" while the bottom CTA's gold button is on screen (the sidebar or top-bar Join
 *   Swarm then turns to the outline style), "out" otherwise.
 * - The CTA ring runs one lap (2.4 s) when its button comes into view, again on hover or focus; nothing loops.
 * - Scrollspy: aria-current on the nav link of the panel being read (at the page's end, the last one on screen). When the
 *   reader enters another section its drop down opens and the last one closes; one they opened by hand stays until then.
 *   On phones the button at the foot of the screen names that panel (Sidebar.tsx HereButton), from the second screen on
 *   and never beside the bottom CTA.
 * - The page keeps itself current (Jesus, Dec 7, 2026: "it can update live as it updates in the market"; this replaces
 *   the old rule that data never changes in front of the reader). It asks the server for a newer copy of the page
 *   (router.refresh(): the same cached ISR page's RSC payload, about 100 KB brotli; no source is called from the
 *   browser) once every 10 minutes while the tab is visible (the page's revalidate since Dec 15, 2026; once a minute
 *   before), at once when the reader comes back after the next ask was due, and, when the CDN handed out an old copy
 *   (rendered more than 10 minutes ago), 1.5 s after load and then a few seconds apart until a copy rendered under
 *   11 minutes ago arrives (lib/hub/freshness.ts nextAskIn). Nothing is asked while
 *   the tab is hidden or the browser is offline, and each ask first checks the page answers (a HEAD request to our own
 *   origin): a refresh whose request fails makes Next load the whole page again, which offline would be the browser's
 *   error page. When the HEAD's Age shows the CDN still holds the copy on screen, nothing is downloaded (sameCopy). React keeps every client state across a refresh (the screener's sort and open row, the heatmaps'
 *   toggles, open tables and How to read this, tooltips, the phone menu, the scroll position).
 * - Between those refreshes the fast numbers follow the market: the live poller (livePoll.ts) asks our own live
 *   endpoint every 5 s while the tab is visible (Hyperliquid's mids, every subnet's alpha price at the newest block),
 *   and the panels redraw their prices, changes and colours from it (lib/hub/live.ts); sizes and orders wait for the
 *   next refresh, so nothing moves in front of the reader.
 * - Tapping a section link in the phone menu closes the menu.
 * - Campaign and affiliate links: the Join Swarm links to the pitch (/join, a[data-join]) carry the page's own utm_*
 *   and ?a= parameters (withCampaign), which the pitch's checkout passes to Whop as attribution and affiliate code.
 */
export default function HubClient({ renderedAt }: { renderedAt: number }) {
  const router = useRouter();
  // isPending stays true until the refreshed copy is on screen
  const [pending, startRefresh] = useTransition();
  const rendered = useRef(renderedAt);
  // the refresh loop's state, kept across renders (each refresh renders this component again with the new renderedAt)
  const loop = useRef({ loadedAt: 0, lastAskAt: null as number | null, retries: 0, asking: false, busySince: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  const plan = useRef<() => void>(() => {});

  // a refreshed copy arrived: a recent one ends the catch-up retries; then the next ask is planned from it
  useEffect(() => {
    rendered.current = renderedAt;
    if (Date.now() + clockSkew() - renderedAt <= RECENT_COPY_MS) loop.current.retries = 0;
    plan.current();
  }, [renderedAt]);
  // a refresh ended (with or without a newer copy): plan the next ask
  useEffect(() => {
    if (pending) return;
    loop.current.busySince = 0;
    plan.current();
  }, [pending]);

  // The refresh loop (lib/hub/freshness.ts nextAskIn): one timer, planned again after every ask, every refresh, every
  // new copy and every return to the tab.
  useEffect(() => {
    const st = loop.current;
    st.loadedAt = Date.now();
    let alive = true;
    // the copy's render time on the browser's clock
    const renderedLocal = () => rendered.current - clockSkew();
    const ask = async () => {
      if (st.asking) return;
      st.asking = true;
      const now = Date.now();
      const urgent = catchingUp({ now, loadedAt: st.loadedAt, renderedAt: renderedLocal(), lastAskAt: st.lastAskAt });
      if (now - renderedLocal() > RECENT_COPY_MS) st.retries++;
      st.lastAskAt = now;
      try {
        // Does the page answer (a refresh whose request fails makes Next load the whole page again: offline, the
        // browser's error page), and is the CDN regenerating it? reload: the CDN's own answer, never a copy in the
        // browser's cache (the CDN ignores the request's no-cache; it never bypasses the cached page).
        const res = await fetch(location.pathname + location.search, { method: "HEAD", cache: "reload", signal: AbortSignal.timeout(10_000) });
        if (!res.ok) return;
        const skew = clockSkewOf(res.headers.get("date"), res.headers.get("age"), Date.now());
        if (skew !== null) setClockSkew(skew);
        const stale = regenerating(res.headers.get("x-vercel-cache"), res.headers.get("x-nextjs-cache"));
        if (!urgent && stale) {
          // the CDN has just started a new copy: fetch that one rather than the old one it still serves
          await new Promise((r) => setTimeout(r, REGEN_WAIT_MS));
        } else if (sameCopy(res.headers.get("age"), Date.now(), renderedLocal())) {
          // the CDN still holds the copy on screen (its Age says so): nothing to download; asked again later
          return;
        }
        if (alive && document.visibilityState === "visible") {
          st.busySince = Date.now();
          startRefresh(() => router.refresh());
        }
      } catch {
        // offline or no answer in 10 s: asked again at the next planned time
      } finally {
        st.asking = false;
        if (alive) plan.current();
      }
    };
    plan.current = () => {
      clearTimeout(st.timer);
      st.timer = undefined;
      if (!alive || st.asking || document.visibilityState !== "visible" || !navigator.onLine) return;
      const now = Date.now();
      // a refresh still on its way: wait for it (the pending effect plans again), but never more than BUSY_MS
      if (st.busySince && now - st.busySince < BUSY_MS) {
        st.timer = setTimeout(() => plan.current(), st.busySince + BUSY_MS - now);
        return;
      }
      st.timer = setTimeout(ask, nextAskIn({ now, loadedAt: st.loadedAt, renderedAt: renderedLocal(), lastAskAt: st.lastAskAt, retries: st.retries }));
    };
    // the tab hidden: nothing is asked (no timer); back, or back online: at once when the next ask was due meanwhile
    const replan = () => plan.current();
    // back from the browser's back-forward cache: the same
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) plan.current();
    };
    document.addEventListener("visibilitychange", replan);
    addEventListener("online", replan);
    addEventListener("pageshow", onPageShow);
    plan.current();
    return () => {
      alive = false;
      clearTimeout(st.timer);
      document.removeEventListener("visibilitychange", replan);
      removeEventListener("online", replan);
      removeEventListener("pageshow", onPageShow);
    };
  }, [router]);

  // the live numbers between refreshes (once: the store and the poller outlive every refresh)
  useEffect(() => startLivePoll(), []);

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

    // Scrollspy: what the nav links to (Sidebar's NAV, read from the links' data-spy), in page order.
    const spyIds = [...new Set([...document.querySelectorAll<HTMLElement>("[data-spy]")].map((a) => a.dataset.spy || ""))].filter(Boolean);
    const here = document.querySelector<HTMLElement>("[data-here-btn] [data-here]");
    // the drop down holding the panel being read is open, the others closed (`name` does it alone in newer browsers)
    const openOnly = (box: HTMLElement, group: Element | null) => {
      for (const d of box.querySelectorAll<HTMLDetailsElement>("details.nav-g")) if (d.open !== (d === group)) d.open = d === group;
    };
    let raf = 0;
    let read = "";
    const spy = () => {
      raf = 0;
      let current = "";
      for (const id of spyIds) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 140) current = id;
      }
      // At the page's end the last sections can never reach that line on tall screens (only the CTA and the footer sit
      // under Exchanges I use): there the last section on screen is the one being read.
      if (Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2) {
        for (const id of spyIds) {
          const el = document.getElementById(id);
          if (el && el.getBoundingClientRect().top < innerHeight) current = id;
        }
      }
      document.documentElement.toggleAttribute("data-here", scrollY > innerHeight * 0.6);
      if (current === read) return;
      read = current;
      let group: Element | null = null;
      for (const a of document.querySelectorAll<HTMLElement>("[data-spy]")) {
        if (a.dataset.spy !== current) {
          a.removeAttribute("aria-current");
          continue;
        }
        a.setAttribute("aria-current", "location");
        group = a.closest("details");
        if (here) here.textContent = a.textContent;
        // the sidebar's list scrolls on its own on a short screen: the panel being read stays in its view
        const box = a.closest<HTMLElement>(".side-nav");
        if (box && group) openOnly(box, group);
        const menuBox = a.closest<HTMLElement>(".menu");
        if (menuBox && !menuBox.matches(":popover-open")) openOnly(menuBox, group);
        if (box) {
          const at = a.getBoundingClientRect(), view = box.getBoundingClientRect();
          if (at.bottom > view.bottom - 12) box.scrollTop += at.bottom - view.bottom + 48;
          else if (at.top < view.top + 44) box.scrollTop -= view.top + 44 - at.top;
        }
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

    // Phone menu: a section link closes it. It opens where it was asked for: under the top bar from the bar's own button,
    // at the foot of the screen from the button there (data-low, hub.css), on the panel being read.
    const menu = document.getElementById("hub-menu");
    for (const b of document.querySelectorAll<HTMLElement>("[popovertarget='hub-menu']")) {
      const from = () => menu?.toggleAttribute("data-low", "hereBtn" in b.dataset);
      b.addEventListener("click", from);
      cleanups.push(() => b.removeEventListener("click", from));
    }
    const onMenuToggle = (e: Event) => {
      if (!menu || (e as ToggleEvent).newState !== "open") return;
      const at = menu.querySelector<HTMLElement>("[aria-current]");
      const group = at?.closest("details") ?? null;
      openOnly(menu, group);
      const top = (group ?? at)?.offsetTop ?? 0;
      menu.scrollTop = Math.max(0, top - 96);
    };
    menu?.addEventListener("toggle", onMenuToggle);
    cleanups.push(() => menu?.removeEventListener("toggle", onMenuToggle));
    const onMenuClick = (e: Event) => {
      if ((e.target as Element).closest("a[href^='#']") && menu && "hidePopover" in menu) {
        try {
          menu.hidePopover();
        } catch {}
      }
    };
    menu?.addEventListener("click", onMenuClick);
    cleanups.push(() => menu?.removeEventListener("click", onMenuClick));

    return () => cleanups.forEach((f) => f());
  }, []);

  return null;
}

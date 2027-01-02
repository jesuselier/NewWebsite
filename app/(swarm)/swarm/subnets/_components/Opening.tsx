"use client";

import { usePathname, useRouter } from "next/navigation";
import { startTransition, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { monogram } from "@/lib/hub/bittensorScreener";
import { hasLine } from "../../_member/line";
import { forget, holdPlace, leave, placeOf, regainPlace, toPlace } from "../../_member/place";
import "./opening.css";

/** What a tap that is not on a link says before it leaves (CandleField.tsx): the address it goes to, and the subnet's name. */
export const OPENING = "swarm:opening";
/** A subnet's own page: "64-chutes", not "64-vs-51" or "scores". */
const PAGE = /^\/(?:swarm\/)?subnets\/([1-9]\d*)-(?!vs-\d+$)[^/]+$/;
/** The page has not come by then: the one underneath is there again. */
const LONGEST_MS = 20_000;
/** A press of the mouse is nearly always a click: the page is asked for then, about a tenth of a second sooner (Chrome and
 * Edge). Only where there is a mouse, as a finger that scrolls presses too, and never for links that are only in view. */
const ASK_SOONER = JSON.stringify({ prefetch: [{ where: { href_matches: ["/subnets/*", "/swarm/subnets/*"] }, eagerness: "conservative" }] });

/** The rows of tabs every page has: at its top, the members' own, at the foot of a phone, at the side. */
const TABS = ".pt, .sn-tabs, .tb, .mem-nav";
/** A tab's page is asked for once a mouse rests on it, and on a phone as the finger lands: these are few, and a tab under a
 * finger or a pointer is nearly always the next page (Jesus, Dec 30, 2026: "make sure loading times are crisp"). */
const TABS_SOONER = { mouse: JSON.stringify({ prefetch: [{ where: { selector_matches: ":is(.pt, .sn-tabs, .mem-nav) a" }, eagerness: "moderate" }] }), touch: JSON.stringify({ prefetch: [{ where: { selector_matches: ".tb a" }, eagerness: "conservative" }] }) };

/** The members' own pages, and a subnet's: that one leads to them, and is itself opened as before (back in a list of
 * subnets, one stands where one was). */
const MINE = /^(?:\/swarm)?\/(?:portfolio|subnets|trending|whales|terminal|hub|crypto|affiliate)$/;
/** One of a member's pages leads to another: the page changes without a new one being loaded. */
const inside = (from: string, to: URL): boolean => document.documentElement.dataset.in !== undefined && (MINE.test(from) || PAGE.test(from)) && MINE.test(to.pathname) && !to.hash;

type Net = { n: string; name: string; logo: string | null; /** The list of all of them. */ all: string; top: number; /** On top of an open window. */ over: boolean };

/**
 * The answer to a tap on a subnet, on every Swarm page (Jesus, Dec 30, 2026: "when i go to click on a subnet it takes
 * forever to actually load the subnet page"). A browser leaves the old page as it is until the new one arrives, so a tap
 * looks as if it did nothing. This puts the top of the subnet's page there at once, its logo and name where they are
 * going to be. It only draws: the link does what it always did. Over an open window too, so a popover.
 * A tapped tab is the open one at once, for the same reason, as in a phone's apps.
 *
 * Between a member's own pages nothing is loaded anew (Dec 31, 2026: "more clicky on mobile"): on a phone every tab was a
 * whole page, its code read and run once more, a second each time on a slower one; an iPhone does not ask for it any
 * sooner (TABS_SOONER is Chrome's). What such a page needs is asked for as the finger lands. The open tab, tapped again,
 * goes to the top, as in a phone's apps; at the top already, it asks for newer numbers. A tab opens where its page was left
 * a moment ago (place.ts); any other link opens at the top.
 */
export default function Opening() {
  const router = useRouter();
  const path = usePathname();
  const box = useRef<HTMLDivElement>(null);
  const landed = useRef(() => {});
  const going = useRef("");
  const at = useRef("");
  const [net, setNet] = useState<Net | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let untap = () => {};
    const close = () => {
      clearTimeout(timer);
      untap();
      const el = box.current;
      if (typeof el?.hidePopover === "function" && el.matches(":popover-open")) el.hidePopover();
    };
    landed.current = close;
    const open = (href: string, name?: string) => {
      const el = box.current;
      const to = new URL(href, location.href);
      const n = to.origin === location.origin && to.pathname !== location.pathname ? PAGE.exec(to.pathname)?.[1] : undefined;
      // (a browser too old for popovers shows what it always did)
      if (!el || !n || typeof el.showPopover !== "function") return;
      // the name and logo are on the page already: in the row that was tapped, or wherever else it shows this subnet
      const mine = `.sn-logo[data-n="${n}"]`;
      const logo = document.querySelector<HTMLElement>(`${mine}[data-on]`) ?? document.querySelector<HTMLElement>(mine);
      // the bars stay where they are; an open window covers them, so then this covers everything
      const over = !!document.querySelector("dialog[open]");
      // (a member's page on a computer has its menu at the side, and starts at the top)
      const side = document.documentElement.dataset.in !== undefined && matchMedia("(min-width: 1024px)").matches;
      const bar = over || side ? 0 : (document.querySelector(".ga-bar")?.getBoundingClientRect().bottom ?? 0);
      flushSync(() => setNet({ n, name: name ?? logo?.dataset.name ?? `Subnet ${n}`, logo: (logo?.dataset.on !== undefined && logo.querySelector("img")?.currentSrc) || null, all: to.pathname.replace(/\/[^/]+$/, ""), top: Math.max(0, bar), over }));
      if (!el.matches(":popover-open")) el.showPopover();
      clearTimeout(timer);
      timer = setTimeout(close, LONGEST_MS);
    };
    const tap = (e: MouseEvent) => {
      // whatever was tapped may lead away from here (the Terminal's Analytics stands at a hash, and opens on Trade again)
      (location.hash ? forget : leave)(location.pathname);
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      // a new tab, or a tap the page answers itself
      if (!a || !hasLine() || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (a.target && a.target !== "_self")) return;
      const nav = a.closest(TABS);
      const to = new URL(a.href);
      const here = to.origin === location.origin && to.pathname === location.pathname;
      if (here && !to.hash && a.closest(".tb")) {
        e.preventDefault();
        if (scrollY < 8) return router.refresh();
        return scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      }
      const go = to.origin === location.origin && !here && inside(location.pathname, to);
      if (go) {
        e.preventDefault();
        going.current = nav ? to.pathname : "";
        startTransition(() => router.push(to.pathname, { scroll: !nav }));
      }
      if (!nav || to.origin !== location.origin || here) return go ? undefined : open(a.href, a.dataset.net);
      close();
      const was = nav.querySelector("[aria-current]");
      was?.removeAttribute("aria-current");
      a.setAttribute("aria-current", "page");
      a.dataset.going = "";
      untap = () => {
        a.removeAttribute("aria-current");
        delete a.dataset.going;
        was?.setAttribute("aria-current", "page");
        untap = () => {};
      };
      timer = setTimeout(close, LONGEST_MS);
    };
    // a mouse over a link, or a finger as it lands
    const near = (e: PointerEvent) => {
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (a && a.origin === location.origin && a.pathname !== location.pathname && inside(location.pathname, new URL(a.href))) router.prefetch(a.pathname);
    };
    const said = (e: Event) => open(...(e as CustomEvent<[href: string, name: string]>).detail);
    addEventListener("click", tap);
    addEventListener("pointerover", near);
    addEventListener(OPENING, said);
    // the page may be kept and come back with the back button
    addEventListener("pagehide", close);
    addEventListener("pageshow", close);
    return () => {
      close();
      removeEventListener("click", tap);
      removeEventListener("pointerover", near);
      removeEventListener(OPENING, said);
      removeEventListener("pagehide", close);
      removeEventListener("pageshow", close);
    };
  }, [router]);
  // the browser's own Back: inside the page, and to a page that is loaded again
  useEffect(() => {
    // the page it leaves is still the one that is drawn (the Terminal keeps its own places)
    const back = () => {
      if (at.current !== location.pathname && !document.querySelector(".tmv")) leave(at.current);
      going.current = location.hash ? "" : location.pathname;
    };
    regainPlace();
    addEventListener("popstate", back);
    addEventListener("pagehide", holdPlace);
    return () => {
      removeEventListener("popstate", back);
      removeEventListener("pagehide", holdPlace);
    };
  }, []);
  // the page that was tapped is here
  useEffect(() => {
    at.current = path;
    landed.current();
  }, [path]);
  useLayoutEffect(() => {
    if (going.current !== path) return;
    going.current = "";
    toPlace(placeOf(path));
  }, [path]);
  useEffect(() => {
    if (!HTMLScriptElement.supports?.("speculationrules")) return;
    const add = (textContent: string) => {
      const rules = Object.assign(document.createElement("script"), { type: "speculationrules", textContent });
      document.head.append(rules);
      return rules;
    };
    const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
    // a member's tabs are asked for above
    const tabs = document.documentElement.dataset.in === undefined;
    const all = [mouse && add(ASK_SOONER), tabs && add(mouse ? TABS_SOONER.mouse : TABS_SOONER.touch)].filter((x) => x !== false);
    return () => all.forEach((rules) => rules.remove());
  }, []);
  return (
    <div ref={box} className="op" popover="manual" role="status" style={net ? { top: net.top } : undefined} data-bar={net?.top ? "" : undefined} data-over={net?.over ? "" : undefined}>
      {net ? (
        <div className="op-in">
          <div className="op-top">
            <a className="op-back" href={net.all} aria-label="All subnets"><svg viewBox="0 0 12 20" width="11" height="18" aria-hidden="true"><path d="M10 2 2 10l8 8" /></svg></a>
            {/* eslint-disable-next-line @next/next/no-img-element -- the picture the page has already */}
            <span className="op-logo" data-on={net.logo ? "" : undefined}>{net.logo ? <img src={net.logo} alt="" /> : <i aria-hidden="true">{monogram(net.name)}</i>}</span>
            <div>
              <p className="op-name">{net.name}</p>
              <p><i>SN</i><s>Bittensor subnet </s>{net.n}</p>
            </div>
          </div>
          <span className="op-room" />
        </div>
      ) : null}
    </div>
  );
}

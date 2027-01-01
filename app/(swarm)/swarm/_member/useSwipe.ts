"use client";

import { useEffect, useRef, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useSteady } from "../terminal/_components/useSteady";

/** From the very side of the screen a swipe is the phone's own: back. */
const EDGE = 24;
/** A finger that has gone this far sideways, and further than up or down, is swiping. */
const START = 10;
/** Let go after this much, or faster than this (px a millisecond), it is the next one. */
const FAR = 64;
const FAST = 0.4;
const EASE = "cubic-bezier(.2, .8, .3, 1)";

/** Whether what is under the finger moves sideways itself: a chart, a row wider than the screen, a field, an open list. */
function taken(from: EventTarget | null, zone: Element): boolean {
  for (let x = from instanceof Element ? from : null; x && x !== zone; x = x.parentElement) {
    if (x.matches("input, select, textarea, dialog, [popover]")) return true;
    const css = getComputedStyle(x);
    if (css.touchAction !== "auto" && css.touchAction !== "manipulation") return true;
    if (/auto|scroll/.test(css.overflowX) && x.scrollWidth > x.clientWidth + 1) return true;
  }
  return false;
}

/**
 * A finger that goes sideways over a page's content goes to the next of its tabs, or to the one before (Dec 31, 2026, after
 * "more clicky on mobile"). What is on the screen follows the finger, and at the last one it gives only a little. `keys`: the
 * tabs in their order; `at`: the open one; `on`: a phone. Up and down stays the browser's own scrolling (touch-action).
 */
export function useSwipe<E extends HTMLElement>(keys: readonly string[], at: string, onPick: (key: string) => void, on: boolean): RefObject<E | null> {
  const zone = useRef<E>(null);
  const beside = useRef<(by: 1 | -1) => string | undefined>(() => undefined);
  useEffect(() => {
    beside.current = (by) => (keys.includes(at) ? keys[keys.indexOf(at) + by] : undefined);
  });
  const pick = useSteady(onPick);
  useEffect(() => {
    const el = zone.current;
    if (!el || !on) return;
    // under a short tab (one still being read) the empty page is its place too
    const page = el.closest<HTMLElement>(".gam") ?? el;
    const both = [el, page].map((x) => [x, x.style.touchAction] as const);
    for (const [x] of both) x.style.touchAction = "pan-y pinch-zoom";
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let held: { id: number; x: number; y: number; dx: number; moved: boolean; t: number; v: number } | null = null;
    const put = (transform: string, opacity: string) => Object.assign(el.style, { transform, opacity });
    const back = () => {
      const from = el.style.transform;
      const dim = el.style.opacity;
      held = null;
      put("", "");
      if (from && !still.matches) el.animate([{ transform: from, opacity: dim || 1 }, { transform: "none", opacity: 1 }], { duration: 180, easing: EASE });
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      // a second finger: it is a pinch
      if (held) return back();
      // (also when the first one is on a chart, and only this one is beside it, on its prices)
      if (!e.isPrimary) return;
      const spot = e.target instanceof Element ? e.target : el;
      if (e.clientX < EDGE || e.clientX > innerWidth - EDGE) return;
      if (el.contains(spot) ? taken(spot, el) : !spot.contains(el) || e.clientY < el.getBoundingClientRect().bottom) return;
      held = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, moved: false, t: e.timeStamp, v: 0 };
    };
    const move = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.id) return;
      const dx = e.clientX - held.x;
      if (!held.moved) {
        if (Math.abs(dx) < START) return;
        if (Math.abs(e.clientY - held.y) > Math.abs(dx)) return void (held = null);
        // from here on it moves with the finger, without a jump
        held = { ...held, moved: true, x: held.x + Math.sign(dx) * START, t: e.timeStamp };
        return;
      }
      const ms = Math.max(1, e.timeStamp - held.t);
      held = { ...held, dx, t: e.timeStamp, v: 0.6 * ((dx - held.dx) / ms) + 0.4 * held.v };
      if (still.matches) return;
      const next = beside.current(dx < 0 ? 1 : -1) !== undefined;
      put(`translateX(${(next ? dx : dx / 5).toFixed(1)}px)`, next ? (1 - Math.min(0.6, Math.abs(dx) / innerWidth)).toFixed(2) : "");
    };
    const up = (e: PointerEvent) => {
      if (!held || e.pointerId !== held.id) return;
      const { moved, dx, v, t } = held;
      const by = dx < 0 ? 1 : -1;
      // a finger that rested before it let go has no speed any more
      const quick = e.timeStamp - t < 80 && Math.abs(v) > FAST && Math.sign(v) === Math.sign(dx) && Math.abs(dx) > START;
      const to = moved && (Math.abs(dx) > FAR || quick) ? beside.current(by) : undefined;
      if (to === undefined) return moved ? back() : void (held = null);
      held = null;
      flushSync(() => pick(to));
      put("", "");
      if (!still.matches) el.animate([{ transform: `translateX(${by * 96}px)`, opacity: 0.1 }, { transform: "none", opacity: 1 }], { duration: 220, easing: EASE });
    };
    const off = (e: PointerEvent) => held?.id === e.pointerId && back();
    page.addEventListener("pointerdown", down);
    // the row under the finger may be gone by then (a list that changes by itself): heard from the window
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", off);
    return () => {
      for (const [x, was] of both) x.style.touchAction = was;
      put("", "");
      page.removeEventListener("pointerdown", down);
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", off);
    };
  }, [on, pick]);
  return zone;
}

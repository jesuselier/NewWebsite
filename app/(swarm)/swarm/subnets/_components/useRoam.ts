"use client";

import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { useSteady } from "../../terminal/_components/useSteady";

/** The window over a longer chart, and what moves it (lib/hub/pastChart.ts has the arithmetic). */
export type Roam = {
  /** The time at its left side, and how many candles across it is; both may be in the middle of one. */
  t0: number;
  n: number;
  /** The newest candle is in sight. */
  live: boolean;
  /** From when to when the prices in sight are (ms); null: as the frame's own words say. */
  shown: readonly [from: number, to: number] | null;
  /** Goes up when a range is chosen: the candles come in anew. */
  turn: number;
  /** So many candles back in time. */
  move: (by: number) => void;
  /** Closer (under 1) or wider, around a place across the chart (0 to 1), on a chart `width` px wide. */
  zoom: (by: number, x: number, width: number) => void;
  back: () => void;
};

/** A finger held still this long reads the candles instead of moving them (ms). */
const HOLD = 320;
/** A finger or a mouse that moved less than this has not moved (px). */
const SLOP = 5;
/** Where a hand is on the chart. */
export type Spot = { clientX: number; clientY: number; pointerType: string };
type Hand = { at: Map<number, { x: number; y: number }>; mode: "none" | "press" | "pan" | "read" | "pinch"; from: { x: number; y: number }; hold: number; glide: number; gap: number; v: number; t: number };

/**
 * Dragging a chart through time (Jesus, Dec 29, 2026: "I should be able to move around the chart to different timelines").
 * A mouse: drag moves it, the wheel zooms, pointing reads a candle. A finger: drag moves it and it glides on, two fingers
 * zoom, a tap or a held finger reads a candle; up and down still scrolls the page. Hands CandleView its pointer events.
 */
export function useRoam(plot: RefObject<HTMLDivElement | null>, roam: Roam | undefined, { find, clear, on }: { find: (e: Spot) => void; clear: () => void; /** What is under this tap is being read already: the tap puts it away. */ on: (e: Spot) => boolean }) {
  const hand = useRef<Hand | null>(null);
  const [grab, setGrab] = useState(false);
  const has = roam !== undefined;
  const move = useSteady((px: number) => {
    const w = plot.current?.clientWidth;
    if (roam && w) roam.move((px / w) * roam.n);
  });
  const read = useSteady((e: Spot) => find(e));
  const wheel = useSteady((e: WheelEvent) => {
    const r = plot.current?.getBoundingClientRect();
    if (!roam || !r) return;
    const unit = e.deltaMode === 1 ? 16 : 1;
    const [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
    if (Math.abs(dx) > Math.abs(dy)) move(-dx);
    // a page longer than the window keeps its wheel; two fingers on a trackpad always zoom (they come with ctrl)
    else if (dy && (e.ctrlKey || e.metaKey || document.documentElement.scrollHeight <= innerHeight + 4)) roam.zoom(Math.exp(Math.min(120, Math.max(-120, dy)) * (e.ctrlKey ? 0.01 : 0.002)), (e.clientX - r.left) / r.width, r.width);
    else return;
    e.preventDefault();
    clear();
  });
  useEffect(() => {
    const el = plot.current;
    if (!has || !el) return;
    // a finger that reads or pinches keeps the page still: only a listener that is not passive can say so
    const still = (e: TouchEvent) => {
      if ((hand.current?.mode === "read" || hand.current?.mode === "pinch") && e.cancelable) e.preventDefault();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("touchmove", still, { passive: false });
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("touchmove", still);
      if (hand.current) {
        clearTimeout(hand.current.hold);
        cancelAnimationFrame(hand.current.glide);
      }
    };
  }, [has, plot, wheel]);
  if (!roam) return null;

  const mine = (): Hand => (hand.current ??= { at: new Map(), mode: "none", from: { x: 0, y: 0 }, hold: 0, glide: 0, gap: 0, v: 0, t: 0 });
  const two = (h: Hand) => {
    const [a, b] = [...h.at.values()];
    return { gap: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2 };
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    const h = mine();
    cancelAnimationFrame(h.glide);
    clearTimeout(h.hold);
    h.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (h.at.size === 2) {
      h.mode = "pinch";
      ({ gap: h.gap, x: h.from.x } = two(h));
      return clear();
    }
    if (h.at.size > 2) return;
    h.mode = "press";
    h.from = { x: e.clientX, y: e.clientY };
    h.v = 0;
    const spot = { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType };
    if (e.pointerType !== "mouse")
      h.hold = window.setTimeout(() => {
        if (h.mode !== "press") return;
        h.mode = "read";
        read(spot);
      }, HOLD);
  };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const h = mine();
    const was = h.at.get(e.pointerId);
    if (!was) return e.pointerType === "mouse" ? find(e) : undefined;
    // let go outside the chart, or over the browser's own menu, before it was held: nobody told us
    if (e.pointerType === "mouse" && !e.buttons) {
      h.at.delete(e.pointerId);
      h.mode = "none";
      setGrab(false);
      return find(e);
    }
    h.at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (h.mode === "pinch" && h.at.size === 2) {
      const r = plot.current!.getBoundingClientRect();
      const now = two(h);
      roam.zoom(h.gap / now.gap, (now.x - r.left) / r.width, r.width);
      move(now.x - h.from.x);
      h.gap = now.gap;
      h.from.x = now.x;
      return;
    }
    if (h.mode === "read") return find(e);
    if (h.mode === "press") {
      if (Math.hypot(e.clientX - h.from.x, e.clientY - h.from.y) < SLOP) return;
      clearTimeout(h.hold);
      h.mode = "pan";
      h.t = e.timeStamp;
      e.currentTarget.setPointerCapture(e.pointerId);
      setGrab(true);
      clear();
    }
    if (h.mode !== "pan") return;
    const dx = e.clientX - was.x;
    const dt = Math.max(1, e.timeStamp - h.t);
    h.v = h.v * 0.6 + (dx / dt) * 0.4;
    h.t = e.timeStamp;
    move(dx);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const h = mine();
    if (!h.at.delete(e.pointerId)) return;
    clearTimeout(h.hold);
    const { mode } = h;
    // one of two fingers left: the other one goes on moving it
    h.mode = mode === "pinch" && h.at.size === 1 ? "pan" : "none";
    if (mode === "press" && e.pointerType !== "mouse" && e.type === "pointerup") {
      if (on(e)) clear();
      else find(e);
    }
    if (mode !== "pan") return;
    setGrab(false);
    if (e.pointerType === "mouse" || e.type !== "pointerup" || e.timeStamp - h.t > 60 || Math.abs(h.v) < 0.2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let last = performance.now();
    const go = (t: number) => {
      const dt = Math.min(40, t - last);
      last = t;
      move(h.v * dt);
      h.v *= Math.exp(-dt / 260);
      if (Math.abs(h.v) > 0.03) h.glide = requestAnimationFrame(go);
    };
    h.glide = requestAnimationFrame(go);
  };
  return { onPointerDown: down, onPointerMove: drag, onPointerUp: up, onPointerCancel: up, "data-grab": grab ? "" : undefined };
}

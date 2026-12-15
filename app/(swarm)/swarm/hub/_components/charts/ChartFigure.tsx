"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { pickHit, stepHit, tipText, type ChartModel } from "@/lib/hub/viz/model";
import ChartSvg from "./ChartSvg";
import ChartTip from "./ChartTip";
import { useChartWidth } from "./useChartWidth";

/**
 * Server design widths (BUILD-SPEC section 5, "Rendering"): the server renders the chart from the same pure layout at
 * its design widths and a container query on the panel body shows the one nearest the body's width, so readers
 * without JavaScript and the first paint are close to right at every width. The spec names two (1,000 px and the
 * phone); a third, middle width is kept because the panel widths fall in three groups, and a figure drawn far from its
 * width scales its text and its height until the exact-width render replaces it:
 *   full panel: 1,000 at a body of 880 px and up, 760 from 600 to 879 (tablets, 1,024 px laptops), 324 below 600;
 *   half panel:   700 at 600 and up (stacked under a 1,000 px content column: tablets and laptops; under 720 so the
 *                 long vs short rows stack as they do there), 520 from 440 to 599 (side by side at 1,440), 324 below 440.
 * 324 px is the plot on a 390 px phone (358 px panel, 16 px padding). After mount the chart is laid out once at its
 * exact width and only that variant stays.
 */
export const DESIGN = {
  full: [1000, 760, 324],
  half: [700, 520, 324],
} as const;

export type ChartFigureProps = {
  /** Unique on the page, e.g. "snt-f" or "sm-51": prefixes the svg's title, desc and clip ids. */
  id: string;
  /** The chart's question (svg <title>) and answer sentence (svg <desc>). A chart that draws other rows at some widths
   * (the Perps view: 10 on a phone, 12 wider) gives the answer as a function of the width its layout is given, so each
   * drawn svg's summary tells what that svg shows. */
  question: string;
  answer: string | ((width: number) => string);
  /**
   * The pure layout at a width (lib/hub/charts/*.ts), closed over the chart's data and controls. Keep it stable
   * (useCallback / useMemo on its inputs): the model is recomputed when it or the width changes.
   */
  layout: (width: number) => ChartModel;
  /**
   * Which design widths the server renders: a panel's ("full", "half"), or three custom widths for a figure that is
   * not the panel's whole width (a small multiple's cell): the figure's width when the panel body is in each of the
   * three ranges above (largest first). The variant shown always follows the panel body's width and the panel's
   * full / half class.
   */
  design?: keyof typeof DESIGN | readonly [number, number, number];
  className?: string;
  /** Controlled active hit (synced crosshairs across small multiples); omit for the figure's own state. */
  active?: number | null;
  onActive?: (index: number | null) => void;
  /** Show the tooltip card for the active hit (default true). Synced panels show it only in the hovered one. */
  tip?: boolean;
  /** Which hit keyboard focus starts on: the first (rows, bars) or the last (time series: the latest). */
  focusStart?: "first" | "last";
  /** Accessible name of the focusable plot (default: the question). */
  label?: string;
};

/** A finger that moves this far (px) before it lifts is scrolling or scrubbing, not tapping. */
const TAP_SLOP = 10;

/**
 * A chart's figure: the SVG (server variants, then exact width), the hover and keyboard layer, the tooltip and an
 * aria-live region. The plot is one tab stop: arrows step through the hits, PageUp / PageDown step 10, Home / End jump,
 * Esc hides the tooltip. Mouse and pen: the nearest hit by the model's hitMode follows the pointer ("x" snaps a
 * crosshair). Touch: nothing is selected while a finger is down; a tap (lifted within 10 px, no pointercancel) shows
 * the tooltip, a sideways drag scrubs, a scroll that starts on the chart leaves it as it was, and a tap outside hides
 * it. Vertical scrolling is never blocked (touch-action: pan-y). On touch and on narrow plots the card sits above (or
 * below) the tapped row, never on it.
 */
export default function ChartFigure(props: ChartFigureProps) {
  const { id, question, answer, layout } = props;
  const say = (w: number) => (typeof answer === "function" ? answer(w) : answer);
  const design = Array.isArray(props.design) ? props.design : DESIGN[(props.design as keyof typeof DESIGN | undefined) ?? "full"];
  const [ref, width] = useChartWidth<HTMLDivElement>();
  const model = useMemo(() => (width === null ? null : layout(width)), [layout, width]);
  const [own, setOwn] = useState<number | null>(null);
  const [via, setVia] = useState<"pointer" | "key" | null>(null);
  const [touchSel, setTouchSel] = useState(false);
  const [live, setLive] = useState("");
  const controlled = props.active !== undefined;
  const raw = controlled ? (props.active ?? null) : own;
  const count = model ? model.hits.length : 0;
  const index = raw !== null && raw < count ? raw : null;
  const hit = model && index !== null ? model.hits[index] : null;
  // Synced figures (controlled) draw the shared crosshair even when the pointer is in another panel.
  const shown = hit && (controlled || via) ? hit : null;
  const frame = useRef(0);
  // The latest selection, for the animation frame callback (a render's closure can be one tap behind).
  const cur = useRef<{ index: number | null; via: "pointer" | "key" | null }>({ index, via });
  useLayoutEffect(() => {
    cur.current = { index, via };
  });
  // The finger that is down on the plot: where it started, and whether it is scrubbing (a sideways drag).
  const finger = useRef<{ id: number; x: number; y: number; scrub: boolean } | null>(null);

  const set = (i: number | null, how: "pointer" | "key" | null) => {
    if (!controlled) setOwn(i);
    setVia(i === null ? null : how);
    props.onActive?.(i);
    if (how === "key" && model && i !== null) setLive(tipText(model.hits[i].tip));
  };

  // A tap outside the plot hides a pointer tooltip.
  useEffect(() => {
    if (via !== "pointer" || index === null) return;
    const off = (e: globalThis.PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) set(null, null);
    };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  });

  const hitAt = (e: PointerEvent<HTMLDivElement>): number | null | undefined => {
    if (!model || !count) return undefined;
    const svg = e.currentTarget.querySelector("svg");
    if (!svg) return undefined;
    const r = svg.getBoundingClientRect();
    if (!r.width) return undefined;
    const x = ((e.clientX - r.left) * model.w) / r.width;
    const y = ((e.clientY - r.top) * model.h) / r.height;
    return pickHit(model, x, y);
  };

  /** Select what is under the pointer: at once for a tap, on the next frame for moves (several in a frame select once). */
  const follow = (e: PointerEvent<HTMLDivElement>, touch: boolean, now = false) => {
    const i = hitAt(e);
    if (i === undefined) return;
    cancelAnimationFrame(frame.current);
    const pick = () => {
      const c = cur.current;
      setTouchSel(touch);
      if (i !== c.index || c.via !== "pointer") set(i, i === null ? null : "pointer");
    };
    if (now) pick();
    else frame.current = requestAnimationFrame(pick);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") {
      finger.current = { id: e.pointerId, x: e.clientX, y: e.clientY, scrub: false };
      return;
    }
    follow(e, false);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") {
      follow(e, false);
      return;
    }
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    // a vertical move is the page scrolling (the browser sends pointercancel); a sideways drag scrubs the chart
    if (!f.scrub && Math.hypot(dx, dy) > TAP_SLOP && Math.abs(dx) > Math.abs(dy)) f.scrub = true;
    if (f.scrub) follow(e, true);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "touch") return;
    const f = finger.current;
    finger.current = null;
    if (!f || f.id !== e.pointerId || f.scrub) return;
    if (Math.hypot(e.clientX - f.x, e.clientY - f.y) > TAP_SLOP) return;
    follow(e, true, true);
  };
  const onPointerCancel = (e: PointerEvent<HTMLDivElement>) => {
    const f = finger.current;
    finger.current = null;
    // the browser took the gesture (a scroll): undo what a scrub started, and anything still waiting for a frame
    if (f && f.id === e.pointerId && f.scrub) {
      cancelAnimationFrame(frame.current);
      if (cur.current.via === "pointer") set(null, null);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!count) return;
    if (e.key === "Escape") {
      if (index !== null) {
        e.preventDefault();
        set(null, null);
      }
      return;
    }
    const next = stepHit(index, e.key, count);
    if (next === null) return;
    e.preventDefault();
    setTouchSel(false);
    set(next, "key");
  };

  const interactive = model !== null && count > 0;
  const scale = model && width ? width / model.w : 1;
  const anchor = hit && model ? { x: (hit.cx ?? hit.x + hit.w / 2) * scale, y: (hit.cy ?? hit.y + hit.h / 2) * scale } : null;
  // Where the card may go: beside the anchor (time series always; rows with a mouse on a wide plot), else above or
  // below the hit's box, so a finger never hides the mark it tapped.
  const box =
    hit && model && anchor
      ? model.hitMode === "x"
        ? { top: anchor.y - 10, bottom: anchor.y + 10 }
        : { top: hit.y * scale, bottom: (hit.y + hit.h) * scale }
      : null;
  const prefer = model && (model.hitMode === "x" || (!touchSel && (width ?? 0) >= 480)) ? "side" : "vertical";
  return (
    <div
      ref={ref}
      className={`c-plot${shown ? " is-hover" : ""}${props.className ? ` ${props.className}` : ""}`}
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? "group" : undefined}
      aria-label={interactive ? `${props.label ?? question} Use the arrow keys to read each value.` : undefined}
      onPointerMove={interactive ? onPointerMove : undefined}
      onPointerDown={interactive ? onPointerDown : undefined}
      onPointerUp={interactive ? onPointerUp : undefined}
      onPointerCancel={interactive ? onPointerCancel : undefined}
      onPointerLeave={
        interactive
          ? (e) => {
              if (e.pointerType === "mouse" && via === "pointer") {
                cancelAnimationFrame(frame.current);
                set(null, null);
              }
            }
          : undefined
      }
      onKeyDown={interactive ? onKeyDown : undefined}
      onFocus={
        interactive
          ? (e) => {
              if (e.target !== e.currentTarget || index !== null) return;
              if (!e.currentTarget.matches(":focus-visible")) return;
              setTouchSel(false);
              const start = model!.start;
              set(start !== undefined && start >= 0 && start < count ? start : props.focusStart === "last" || model!.hitMode === "x" ? count - 1 : 0, "key");
            }
          : undefined
      }
      onBlur={
        interactive
          ? (e) => {
              if (e.target === e.currentTarget && via === "key") set(null, null);
            }
          : undefined
      }
    >
      {model ? (
        <ChartSvg model={model} ids={`${id}-x`} question={question} answer={say(model.w)} hit={shown} focusBox={via === "key" && model.hitMode !== "x"} />
      ) : (
        <>
          {design.map((w, i) => (
            <ChartSvg key={i} model={layout(w)} ids={`${id}-v${i + 1}`} question={question} answer={say(w)} className={`cv-${i + 1}`} />
          ))}
        </>
      )}
      {shown && anchor && box && props.tip !== false && model && width ? (
        <ChartTip tip={shown.tip} x={anchor.x} y={anchor.y} plotW={width} plotH={model.h * scale} box={box} prefer={prefer} allowLeft={model.hitMode === "x"} />
      ) : null}
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
    </div>
  );
}

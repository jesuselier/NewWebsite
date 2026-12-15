"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Tip } from "@/lib/hub/viz/model";

/**
 * The tooltip card (BUILD-SPEC section 5): #16161A, 1px #232328, radius 10, no shadow; the value first (strong,
 * --viz-label), the name second (--viz-tick), then rows keyed by a short line (never a box). Placed in px inside the
 * plot: with `prefer` "side", right of the anchor (x, y), or left of it when `allowLeft` (time series: the crosshair is
 * the mark) and the right has no room; otherwise, and always with "vertical" (touch, narrow plots), above the hit's box
 * (`box`, top and bottom in px), or below it when there is no room above, so the card never covers what was tapped;
 * when neither has room, the side that spills less, held inside the plot.
 * Text only, as React text nodes. Not focusable and not announced itself (the figure's aria-live region says the same
 * words).
 */
export default function ChartTip({
  tip,
  x,
  y,
  plotW,
  plotH,
  box,
  prefer,
  allowLeft,
}: {
  tip: Tip;
  x: number;
  y: number;
  plotW: number;
  plotH: number;
  box: { top: number; bottom: number };
  prefer: "side" | "vertical";
  allowLeft: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const beside = Math.max(-8, Math.min(y - th / 2, plotH - th + 8));
    let left: number;
    let top: number;
    if (prefer === "side" && x + 14 + tw <= plotW) {
      left = x + 14;
      top = beside;
    } else if (prefer === "side" && allowLeft && x - 14 - tw >= 0) {
      left = x - 14 - tw;
      top = beside;
    } else {
      left = Math.max(0, Math.min(plotW - tw, x - tw / 2));
      const above = box.top - th - 8;
      const below = box.bottom + 8;
      const last = plotH - th + 8;
      // above, else below; when neither fits, the side that spills less, held inside the plot (Dec 15, 2026: a card
      // under the Supply chart's root mint ring at 390 px ran 7 px past the panel, which clips it)
      top = above >= -12 ? above : below <= last ? below : Math.max(-12, Math.min(last, -12 - above < below - last ? above : below));
    }
    setPos({ left: Math.round(left), top: Math.round(top) });
  }, [tip, x, y, plotW, plotH, box.top, box.bottom, prefer, allowLeft]);
  return (
    <div
      ref={ref}
      className={`tip${pos ? " show" : ""}`}
      aria-hidden="true"
      style={pos ? { transform: `translate(${pos.left}px, ${pos.top}px)` } : undefined}
    >
      <div className="tip-v">{tip.value}</div>
      {tip.name ? <div className="tip-n">{tip.name}</div> : null}
      {tip.rows && tip.rows.length ? (
        <div className="tip-rows">
          {tip.rows.map((r, i) => (
            <div className={`tip-r${r.key ? "" : " nokey"}`} key={i}>
              {r.key ? <i className={`k-${r.key}`} /> : null}
              <b>{r.a}</b>
              <span>{r.b || ""}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

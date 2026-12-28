import { useEffect, useId, useState, type PointerEvent } from "react";

export type BarTip = { i: number; x: number };

/**
 * The tooltip of a chart of columns (burns, gamma, Venice): a mouse leaving the plot closes it, a finger lifting does not
 * (Dec 28, 2026: a tap's numbers went with the finger). A tap anywhere else closes it, and so does a scroll that starts
 * on the chart. Spread `plot` on the plot.
 */
export function useTip() {
  const [tip, setTip] = useState<BarTip | null>(null);
  const id = useId();
  const open = tip !== null;
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const at = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tip]") : null;
      if (at?.dataset.tip !== id) setTip(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, id]);
  const plot = {
    "data-tip": id,
    onPointerLeave: (e: PointerEvent) => {
      if (e.pointerType !== "touch") setTip(null);
    },
    onPointerCancel: () => setTip(null),
  };
  return { tip, setTip, plot };
}

"use client";

import { useId, useRef, useState } from "react";
import { DAY, HOUR } from "@/lib/hub/subnetCandles";

/** What one candle covers, as traders write it: 1H, 4H, 1D, 1W. */
const frameOf = (step: number): string => (step < DAY ? `${Math.round(step / HOUR)}H` : step % (7 * DAY) ? `${Math.round(step / DAY)}D` : `${step / (7 * DAY)}W`);

/**
 * The time frame as one button (Jesus, Dec 30, 2026: "people can change time frames on that 30m there instead of it showing
 * the different time frames you just click and it changes"): what a candle covers, and a click brings the others up under
 * it. A native popover, so no tile cuts it off.
 */
export default function Frames<K extends string>({ value, options, onPick }: { value: K; options: readonly { key: K; label: string; step: number; each: string }[]; onPick: (key: K) => void }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const on = options.find((o) => o.key === value) ?? options[0];
  const place = () => {
    const at = button.current?.getBoundingClientRect();
    if (!at || !box.current) return;
    box.current.style.left = `${Math.max(8, Math.min(at.left, innerWidth - 232))}px`;
    box.current.style.top = `${at.bottom + 4}px`;
  };
  const off = () => box.current?.matches(":popover-open") && box.current.hidePopover();
  return (
    <>
      <button ref={button} type="button" className="fr-on" popoverTarget={id} aria-haspopup="menu" aria-expanded={open} aria-label={`Time frame: ${on.each} candles, ${on.label}`} onClick={place}>
        {frameOf(on.step)}
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div ref={box} id={id} className="fr" popover="auto" role="menu" aria-label="Time frame" onPointerDown={(e) => e.stopPropagation()} onToggle={(e) => setOpen(e.newState === "open")}>
        {options.map((o) => (
          <button key={o.key} type="button" role="menuitemradio" aria-checked={o.key === value} onClick={() => { off(); onPick(o.key); }}><b>{frameOf(o.step)}</b><i>{o.label === "All" ? "All of it" : o.label}</i></button>
        ))}
      </div>
    </>
  );
}

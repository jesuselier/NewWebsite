"use client";

import { useId, useRef, useState } from "react";
/**
 * The time frame as one button (Jesus, Dec 30, 2026: "people can change time frames on that 30m there instead of it showing
 * the different time frames you just click and it changes"): what a candle covers (lib/hub/frames.ts), and a click brings
 * the others up under it. A native popover, so no tile cuts it off.
 */
export default function Frames<K extends string>({ value, options, onPick }: { value: K; options: readonly { key: K; label: string; each: string }[]; onPick: (key: K) => void }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const on = options.find((o) => o.key === value) ?? options[0];
  const place = () => {
    const at = button.current?.getBoundingClientRect();
    if (!at || !box.current) return;
    box.current.style.left = `${at.left}px`;
    // all of them on the screen, however low the button is
    box.current.style.top = `${Math.max(8, Math.min(at.bottom + 4, innerHeight - options.length * 44 - 16))}px`;
  };
  const off = () => box.current?.matches(":popover-open") && box.current.hidePopover();
  return (
    <>
      <button ref={button} type="button" className="fr-on" popoverTarget={id} aria-haspopup="menu" aria-expanded={open} aria-label={`${on.label}, a candle for every ${on.each}`} onClick={place}>
        {on.label}
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div ref={box} id={id} className="fr" popover="auto" role="menu" aria-label="Time frame" onPointerDown={(e) => e.stopPropagation()} onToggle={(e) => setOpen(e.newState === "open")}>
        {options.map((o) => (
          <button key={o.key} type="button" role="menuitemradio" aria-checked={o.key === value} aria-label={o.each} onClick={() => { off(); onPick(o.key); }}>{o.label}</button>
        ))}
      </div>
    </>
  );
}

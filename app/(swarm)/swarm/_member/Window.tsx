"use client";

import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import Safe from "../terminal/_components/Safe";
import "./window.css";

/**
 * The window over a members' page (Jesus, Dec 28, 2026: "I should be able to see top 10 wallets by clicking on it"). A
 * native dialog: Escape, the focus and the page behind it are the browser's. `at`: what it shows; a new one starts at
 * its top. `onBack`: where the back button goes; none, no button, and then the title (`.mw-top`, the first thing in it)
 * stands on the close button's line and stays in view while the rest is read. On a phone it comes up from the foot of the
 * screen, and a pull on its top takes it away.
 */
export default function Window({ open, label, at, wide, onClose, onBack, children }: { open: boolean; /** A wallet's portfolio: more room, and as tall while it is read as after. */ wide?: boolean; label: string; at: string; onClose: () => void; onBack?: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
      el.focus();
    }
    if (!open && el.open) el.close();
  }, [open]);
  // one that opens is at its top already. Asked of a closed one, it made every page lay itself out once more as it opened
  const last = useRef(at);
  useEffect(() => {
    if (last.current !== at && box.current?.open) box.current.scrollTo(0, 0);
    last.current = at;
  }, [at]);
  // from where the pull began, and since when
  const from = useRef<{ y: number; t: number } | null>(null);
  const pull = (e: PointerEvent<HTMLElement>) => {
    const el = box.current;
    if (!el || !from.current) return;
    const by = Math.max(0, e.clientY - from.current.y);
    if (by > 8 && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
    el.style.translate = by > 8 ? `0 ${by}px` : "";
  };
  const drop = (e: PointerEvent<HTMLElement>, off = false) => {
    const el = box.current;
    if (!el || !from.current) return;
    const by = e.clientY - from.current.y;
    const fast = by > 32 && by / (e.timeStamp - from.current.t) > 0.3;
    from.current = null;
    el.style.translate = "";
    if (!off && (by > 120 || fast)) onClose();
  };
  return (
    <dialog ref={box} tabIndex={-1} className="mw-sheet" data-wide={wide || undefined} aria-label={label} onClose={onClose} onClick={(e) => e.target === box.current && onClose()}>
      {open ? (
        <div
          className="mw-in"
          data-back={onBack ? "" : undefined}
          onPointerDown={(e) => { if (e.pointerType !== "mouse" && matchMedia("(max-width: 767px)").matches && (e.target as Element).closest(".mw-head, .mw-top")) from.current = { y: e.clientY, t: e.timeStamp }; }}
          onPointerMove={pull}
          onPointerUp={drop}
          onPointerCancel={(e) => drop(e, true)}
        >
          <div className="mw-head">
            {onBack ? <button type="button" className="sp-back" onClick={onBack}>Back</button> : <span />}
            <button type="button" className="mw-x" onClick={onClose}><span className="sr-only">Close</span><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9l-9 9" /></svg></button>
          </div>
          <Safe of={at} note="mw-note">{children}</Safe>
        </div>
      ) : null}
    </dialog>
  );
}

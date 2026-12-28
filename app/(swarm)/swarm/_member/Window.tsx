"use client";

import { useEffect, useRef, type ReactNode } from "react";
import "./window.css";

/**
 * The window over a members' page (Jesus, Dec 28, 2026: "I should be able to see top 10 wallets by clicking on it"). A
 * native dialog: Escape, the focus and the page behind it are the browser's. `at`: what it shows; a new one starts at
 * its top. `onBack`: where the back button goes; none, no button.
 */
export default function Window({ open, label, at, onClose, onBack, children }: { open: boolean; label: string; at: string; onClose: () => void; onBack?: () => void; children: ReactNode }) {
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
  useEffect(() => {
    box.current?.scrollTo(0, 0);
  }, [at]);
  return (
    <dialog ref={box} tabIndex={-1} className="mw-sheet" aria-label={label} onClose={onClose} onClick={(e) => e.target === box.current && onClose()}>
      {open ? (
        <div className="mw-in">
          <div className="mw-head">
            {onBack ? <button type="button" className="sp-back" onClick={onBack}>Back</button> : <span />}
            <button type="button" className="mw-x" onClick={onClose}><span className="sr-only">Close</span><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9l-9 9" /></svg></button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

"use client";

import { useState, type ReactNode } from "react";

/**
 * Shows the first rows of a list or table, with a button for the rest. Without JavaScript every row shows and the
 * button is hidden (CSS keys on html[data-js], set before first paint, so nothing moves on load).
 */
export default function ShowMore({ children, more, less }: { children: ReactNode; more: string; less: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`more${open ? " open" : ""}`}>
      {children}
      <button type="button" className="btn-out more-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? less : more}
      </button>
    </div>
  );
}

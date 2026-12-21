"use client";

import { useState, type ReactNode } from "react";

/**
 * Around the Subnet shorts table (Dec 21, 2026: 25 rows were two phone screens): the first rows show, the ones marked
 * r-more wait behind the button under the table, as the screener's (hub.css .more). Every row is in the server HTML and
 * shows without JavaScript, where there is no button. Folding it again keeps the button on screen.
 */
export default function ShortsFold({ words, children }: { words: string; children: ReactNode }) {
  const [all, setAll] = useState(false);
  const toggle = (btn: HTMLButtonElement) => {
    setAll(!all);
    if (!all) return;
    requestAnimationFrame(() => {
      const r = btn.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) btn.scrollIntoView({ block: "end" });
    });
  };
  return (
    <div className={all ? "more open" : "more"}>
      {children}
      <button type="button" className="btn-out snt-all" aria-expanded={all} aria-controls="sh-x" onClick={(e) => toggle(e.currentTarget)}>
        {all ? "Show fewer" : words}
      </button>
    </div>
  );
}

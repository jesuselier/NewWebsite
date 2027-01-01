"use client";

import { useEffect } from "react";

/** Something is being typed, moved or resized with the keys already. */
const TAKEN = 'input, textarea, select, [contenteditable], [role="slider"], .tm-size';
/** A key held down goes to the next subnet this often at most: each one asks for its chart. */
const STEP_MS = 150;

/**
 * The Terminal by keyboard, on a computer (Dec 30, 2026): "/" opens the chart's list with the field ready to type in, and
 * the up and down arrows go through the list of subnets, as a tap on each would. A window or a list that is open keeps its own
 * keys, and with the list of subnets off the screen the arrows scroll the page as ever. `chart`: the tile "/" is for.
 */
export function useKeys(on: boolean, chart: string | undefined): void {
  useEffect(() => {
    if (!on) return;
    let last = 0;
    /** Trending has a subnet once for each of its moves: which of them the arrows are at. */
    let at: Element | null = null;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.target instanceof Element && e.target.closest(TAKEN)) return;
      if (document.querySelector("dialog[open], :popover-open")) return;
      if (e.key === "/") {
        const name = chart === undefined ? null : document.querySelector<HTMLElement>(`.tm-tile[data-id="${chart}"] .tm-name`);
        if (!name?.getClientRects().length) return;
        e.preventDefault();
        return name.click();
      }
      if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.shiftKey) return;
      const box = document.querySelector('.tm-tile[data-kind="board"]');
      const rows = [...(box?.querySelectorAll<HTMLElement>(".bd-row[data-peek]") ?? [])];
      const place = box?.getBoundingClientRect();
      if (!rows.length || !place?.height || place.bottom < 0 || place.top > innerHeight) return;
      e.preventDefault();
      if (e.repeat && e.timeStamp - last < STEP_MS) return;
      last = e.timeStamp;
      const lit = rows.filter((r) => r.hasAttribute("aria-current"));
      const from = rows.indexOf(lit.find((r) => r === at) ?? lit[0]);
      const to = rows[from < 0 && e.key === "ArrowUp" ? rows.length - 1 : from + (e.key === "ArrowDown" ? 1 : -1)];
      if (!to) return;
      at = to;
      // a row that was tapped has the focus, and hands it on
      if (document.activeElement?.matches(".bd-row")) to.focus({ preventScroll: true });
      to.click();
      to.scrollIntoView({ block: "nearest" });
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [on, chart]);
}

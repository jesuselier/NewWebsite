"use client";

import { useId, type ReactNode, type ToggleEvent } from "react";

/** Under the label on a computer, over the thumb on a phone (subnets.css), and closed by a tap anywhere else. */
function place(e: ToggleEvent<HTMLElement>) {
  if (e.newState !== "open") return;
  const note = e.currentTarget;
  note.removeAttribute("style");
  const at = document.querySelector(`[popovertarget="${note.id}"]`)?.getBoundingClientRect();
  if (!at || window.innerWidth < 768) return;
  note.style.left = `${Math.max(16, Math.min(at.left, window.innerWidth - 336))}px`;
  if (at.bottom < window.innerHeight * 0.6) note.style.top = `${at.bottom + 8}px`;
  else note.style.bottom = `${window.innerHeight - at.top + 8}px`;
  window.addEventListener("scroll", () => note.matches(":popover-open") && note.hidePopover(), { once: true, passive: true, capture: true });
}

/** A label that says what it means when it is tapped (Dec 29, 2026): the words are in the page and out of the way. */
export default function Term({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <>
      <button type="button" className="tl" popoverTarget={id}>{label}</button>
      <span className="tl-n" id={id} popover="auto" onBeforeToggle={place}><b>{label}</b>{children}</span>
    </>
  );
}

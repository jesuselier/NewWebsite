"use client";

import { Activity, useState, type ReactNode } from "react";
import { useSelectedLayoutSegment } from "next/navigation";

// The Terminal's two sides (Dec 31, 2026): the address says which one is on, /terminal or /hub.

export const useOnTrade = (): boolean => useSelectedLayoutSegment() !== "hub";

/**
 * Trade's tiles, there from the first time a member looks at them and kept from then on: while Analytics is on they are not
 * drawn, and nothing of theirs runs or asks (React's Activity). Coming back they are as they were left.
 */
export function TradeRoom({ children }: { children: ReactNode }) {
  const on = useOnTrade();
  const [was, setWas] = useState(on);
  if (on && !was) setWas(true);
  return was || on ? <Activity mode={on ? "visible" : "hidden"}>{children}</Activity> : null;
}

/** What belongs to the tiles only: the Edit button. */
export function OnTrade({ children }: { children: ReactNode }) {
  return useOnTrade() ? children : null;
}

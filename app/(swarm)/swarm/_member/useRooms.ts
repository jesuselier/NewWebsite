"use client";

import { useRef } from "react";
import { useSwipe } from "./useSwipe";

/** A phone's page of several lists, one at a time behind a switch that stays in sight (.dk-tabs, desk.css): a tap or a swipe
    goes to the next, and from deep in a long one to the top of it, right under the switch. `on`: it is a phone. */
export function useRooms<K extends string>(keys: readonly K[], at: K, onPick: (next: K) => void, on: boolean) {
  const bar = useRef<HTMLDivElement>(null);
  const go = (next: K) => {
    onPick(next);
    const top = bar.current?.parentElement?.getBoundingClientRect().top ?? 0;
    const under = bar.current?.getBoundingClientRect().top ?? 0;
    if (top < under) scrollTo({ top: scrollY + top - under, behavior: "instant" });
  };
  const zone = useSwipe<HTMLDivElement>(keys, at, (next) => go(next as K), on);
  return { bar, zone, go };
}

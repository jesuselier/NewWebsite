"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { hasLine } from "./line";

const EVERY_MS = 10 * 60_000;
/** A copy older than this was due already: the visit that got it is what has the next one made. */
const LATE_MS = EVERY_MS + 120_000;
/** When a copy made of old readings asks for the next one, in seconds: the first time starts it, the second mostly has it. */
const SOON_S = [6, 10, 20, 45];

/**
 * A members' page left open asks for its own newer copy (Jesus, Dec 28, 2026: "it should be often enough people can use
 * the info like a trading terminal"): when it is ten minutes old, and at once when the tab comes back to it older than
 * that. The prices and the trades between two copies are live already (livePoll.ts, tapeStore.ts). `at`: when the
 * page's numbers were read. `soon`: it was made at once, of old readings (lib/hub/cached.ts quickly), and new ones are
 * being read.
 */
export default function KeepFresh({ at, soon = false }: { at: number; soon?: boolean }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const here = () => document.visibilityState === "visible" && hasLine();
    const due = () => here() && Date.now() - last >= EVERY_MS;
    const ask = () => {
      if (!due()) return;
      last = Date.now();
      router.refresh();
    };
    // a page out of a browser's or a phone's memory can be hours old too. New numbers end this effect and what it still had to ask
    const wait = soon || Date.now() - at > LATE_MS ? SOON_S.map((s) => setTimeout(() => here() && router.refresh(), s * 1000)) : [];
    const t = setInterval(ask, 30_000);
    document.addEventListener("visibilitychange", ask);
    addEventListener("pageshow", ask);
    return () => {
      wait.forEach(clearTimeout);
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
      removeEventListener("pageshow", ask);
    };
  }, [router, at, soon]);
  return null;
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY_MS = 30 * 60_000;

/**
 * A members' page left open asks for its own newer copy (Jesus, Dec 28, 2026: "it should be often enough people can use
 * the info like a trading terminal"): when it is half an hour old, and at once when the tab comes back to it older than
 * that. The prices and the trades between two copies are live already (livePoll.ts, tapeStore.ts). `at`: when the
 * page's numbers were read.
 */
export default function KeepFresh({ at }: { at: number }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const due = () => document.visibilityState === "visible" && navigator.onLine && Date.now() - last >= EVERY_MS;
    const ask = () => {
      if (!due()) return;
      last = Date.now();
      router.refresh();
    };
    // a page out of a browser's or a phone's memory can be hours old
    // (the first copy it gets may still be the old one, handed out while a new one is made: asked once more in a minute)
    if (Date.now() - at > 2 * EVERY_MS) {
      router.refresh();
      last -= EVERY_MS - 60_000;
    }
    const t = setInterval(ask, 30_000);
    document.addEventListener("visibilitychange", ask);
    addEventListener("pageshow", ask);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", ask);
      removeEventListener("pageshow", ask);
    };
  }, [router, at]);
  return null;
}

"use client";

import { useEffect } from "react";

/** A phone on its side (terminal.css has the same words: there the chart is as tall as the screen). */
const SIDE = "(max-width: 1023px) and (max-height: 500px) and (orientation: landscape)";

/** With the chart open (`on`), turning the phone gives the chart the whole screen, and turning it back brings the page's top back. What is over the chart is a swipe away. */
export function useTurned(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const side = matchMedia(SIDE);
    let late = 0;
    const put = () => {
      const top = side.matches ? document.querySelector(".tm-tile")?.getBoundingClientRect().top : -scrollY;
      if (top) scrollBy({ top: side.matches ? top - 4 : top, behavior: "instant" });
    };
    const turn = () => {
      requestAnimationFrame(put);
      // an iPhone is still turning at the first one
      clearTimeout(late);
      late = window.setTimeout(put, 250);
    };
    side.addEventListener("change", turn);
    return () => {
      side.removeEventListener("change", turn);
      clearTimeout(late);
    };
  }, [on]);
}

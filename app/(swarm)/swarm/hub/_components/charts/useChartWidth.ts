"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

/**
 * The plot's width in CSS px, measured after mount (useLayoutEffect, so the exact-width chart replaces the server's two
 * design-width variants before the browser paints the hydrated page) and kept current with a ResizeObserver. null on
 * the server and in the first client render (hydration then matches the server HTML).
 */
export function useChartWidth<T extends HTMLElement = HTMLDivElement>(): [RefObject<T | null>, number | null] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = Math.floor(el.clientWidth);
      if (w > 0) setWidth((old) => (old !== null && Math.abs(old - w) < 1 ? old : w));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

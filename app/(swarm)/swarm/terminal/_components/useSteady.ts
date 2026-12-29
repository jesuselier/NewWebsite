"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

/** The same function all along that always does what the newest render says: a tile it is handed to is drawn again for its own numbers only. For what a tap calls, not for use while drawing. */
export function useSteady<A extends unknown[]>(does: (...args: A) => void): (...args: A) => void {
  const now = useRef(does);
  useLayoutEffect(() => {
    now.current = does;
  });
  return useCallback((...args: A) => now.current(...args), []);
}

"use client";

import type { LiveChain, LiveData, LiveMids } from "@/lib/hub/live";
import { useLiveSelect } from "./liveStore";

// The panels' hooks over the live store (liveStore.ts): each returns one part of the live numbers, the same object
// until that part changes, or null on the server, at hydration and before the first answer (the server's numbers).

/** Hyperliquid's mids (every perp, USD) and when they were read. */
export function useLiveMids(): LiveMids | null {
  return useLiveSelect((s) => (s.data as LiveData).hl);
}

/** Every subnet's alpha price at the chain's newest finalized block, the block and its time. */
export function useLiveChain(): LiveChain | null {
  return useLiveSelect((s) => (s.data as LiveData).bt);
}

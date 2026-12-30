"use client";

import { stillSince, type LiveBar, type LiveChain, type LiveData, type LiveMids } from "@/lib/hub/live";
import { useLiveSelect } from "./liveStore";

// The panels' hooks over the live store (liveStore.ts): each returns one part of the live numbers, the same object
// until that part changes, or null on the server, at hydration and before the first answer (the server's numbers).

/** Hyperliquid's mids (every perp, USD) and when they were read. */
export function useLiveMids(): LiveMids | null {
  return useLiveSelect((s) => (s.data as LiveData).hl);
}

/** TAO's price in dollars alone, read after `from` (ms): its reader draws again when TAO moved, not at every answer. */
export function useLiveTao(from = 0): number | null {
  return useLiveSelect((s) => {
    const { hl } = s.data as LiveData;
    return hl && hl.t > from ? (hl.mids.get("TAO") ?? null) : null;
  });
}

/** The minute TAO's price was last read in (ms): what its shortest candles go by. */
export function useLiveMinute(on: boolean): number | null {
  return useLiveSelect((s) => {
    const t = on ? (s.data as LiveData).hl?.t : undefined;
    return t === undefined ? null : Math.floor(t / 60_000) * 60_000;
  });
}

/** TAO's hourly candles over the past day, for a page that shows them. */
export function useLiveBars(on: boolean): readonly LiveBar[] | null {
  return useLiveSelect((s) => (on ? ((s.data as LiveData).hl?.tao ?? null) : null));
}

/** Every subnet's alpha price at the newest block heard, the block and its time. */
export function useLiveChain(): LiveChain | null {
  return useLiveSelect((s) => (s.data as LiveData).bt);
}

/** When the chain made its last block (ms), while it stands still; null as long as it runs. */
export function useStill(): number | null {
  return useLiveSelect((s) => stillSince(s.data as LiveData));
}

/** Whether both prices have come, so that the one above says something. */
export function useLiveKnown(): boolean {
  return useLiveSelect((s) => ((s.data as LiveData).hl && (s.data as LiveData).bt ? true : null)) ?? false;
}

/** The minute it is while the chain stands still, as its own newest block no longer tells it; null as long as it runs. */
export const useStillNow = (): number | null => useLiveMinute(useStill() !== null);

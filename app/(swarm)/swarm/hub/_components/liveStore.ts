"use client";

import { useSyncExternalStore } from "react";
import type { SourceId } from "@/lib/hub/types";

// The page's live numbers in the browser: one small store that the live poller (livePoll.ts, started by HubClient.tsx;
// it asks our own origin only) fills and the panels read with useSyncExternalStore, so every panel sees the same answer
// at the same render. Before the first answer, during server rendering and at hydration every panel reads null and
// shows the server's numbers.
//
//   publishLive({ asOf: liveAsOf(data), data }) after each answer that brings something newer (lib/hub/live.ts
//   mergeLive; a failure publishes nothing, so the last numbers stay). Panels read their part with useLiveMids() or
//   useLiveChain() (liveData.ts) and derive their numbers with the pure functions in lib/hub/live.ts, the same formulas
//   the server uses, so a live tile and a server-rendered tile can never disagree.
//   `asOf` says, per source, how new the live numbers for that source are: PanelShell takes the newer of it and the
//   server's read for its age note, so a panel kept current by the poller never reads "updated 12 min ago".
// The store survives router.refresh() (module state), so the live numbers stay on screen across the minute refreshes.

export type LiveState = {
  /** Per source, when the live numbers that keep it current were read (ms). */
  asOf: Partial<Record<SourceId, number>>;
  /** The decoded answer of the live endpoint (its shape is the endpoint's). */
  data: unknown;
};

let state: LiveState | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => state;
const getServerSnapshot = () => null;

/** Replaces the live state (one object per answer, so React sees the change) and tells every reader. */
export function publishLive(next: LiveState): void {
  state = next;
  for (const listener of listeners) listener();
}

/** The live state now, outside React (null before the first answer). */
export function readLive(): LiveState | null {
  return state;
}

/** The live state; null during server rendering and hydration (the server's numbers) and before the first answer. */
export function useLive(): LiveState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * One part of the live state, picked by `select` (which returns the same object until that part changes: mergeLive
 * keeps it), so a panel re-renders only when its own numbers change; null on the server, at hydration and before the
 * first answer.
 */
export function useLiveSelect<T>(select: (s: LiveState) => T | null): T | null {
  return useSyncExternalStore(subscribe, () => (state ? select(state) : null), getServerSnapshot);
}

/** When the live numbers for `source` were read (ms), or null when nothing live keeps that source current. */
export function useLiveAsOf(source: SourceId): number | null {
  // a number snapshot: a panel re-renders only when its own source's time changes
  return useSyncExternalStore(subscribe, () => liveAsOf(state, source), getServerSnapshot);
}

function liveAsOf(s: LiveState | null, source: SourceId): number | null {
  const t = s ? s.asOf[source] : undefined;
  return typeof t === "number" && Number.isFinite(t) ? t : null;
}

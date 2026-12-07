"use client";

import { useSyncExternalStore } from "react";
import type { SourceId } from "@/lib/hub/types";

// The page's live numbers in the browser: one small store that a poller fills and the panels read with
// useSyncExternalStore, so every panel sees the same answer at the same render. Nothing fills it until the live poller
// is wired in (it polls our own origin only); until then every panel reads null and shows the server's numbers.
//
// How to plug a poller in:
//   publishLive({ asOf: { marks: readAt }, data }) after each good answer (keep the last one on a failure: do nothing).
//   Panels read their numbers with useLive() (null until the first answer) and derive them with the pure functions in
//   lib/hub, the same ones the server uses, so a live tile and a server-rendered tile can never disagree.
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

/** When the live numbers for `source` were read (ms), or null when nothing live keeps that source current. */
export function useLiveAsOf(source: SourceId): number | null {
  // a number snapshot: a panel re-renders only when its own source's time changes
  return useSyncExternalStore(subscribe, () => liveAsOf(state, source), getServerSnapshot);
}

function liveAsOf(s: LiveState | null, source: SourceId): number | null {
  const t = s ? s.asOf[source] : undefined;
  return typeof t === "number" && Number.isFinite(t) ? t : null;
}

"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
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
// The store survives router.refresh() (module state), so the live numbers stay on screen across the page's refreshes.
//
// Panels far from the screen (Dec 20, 2026, speed audit): every reader inside a panel reads the store through its
// panel's gate (PanelGate, one per PanelShell, handed down by PanelGateContext). While the panel is near the screen
// (nearScreen.ts: within about a screen of the view, or landed on by a jump) the gate passes each new state on at once;
// far from it, the panel's readers keep the state they last showed, its numbers and its age note together, and nothing
// in it redraws. When it comes near, every reader in it moves to the newest state in one update, before the frame that
// shows it. Readers outside the panels (the sections' Updated stamps, the quick search) read the store itself and stay
// live. The poll, its answers and the server HTML are unchanged.

export type LiveState = {
  /** Per source, when the live numbers that keep it current were read (ms). */
  asOf: Partial<Record<SourceId, number>>;
  /** The decoded answer of the live endpoint (its shape is the endpoint's). */
  data: unknown;
};

let state: LiveState | null = null;
const listeners = new Set<() => void>();

/** Follows the store: `listener` is told after each publishLive, until the returned function is called. */
export function subscribeLive(listener: () => void): () => void {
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

/**
 * A panel's view of the store. Near the screen it shows every new state as it comes; far from it, the state it last
 * showed. `shown` is what the panel's readers render, `subscribe` tells them when it changes, `setNear` is told by
 * nearScreen.ts when the panel comes near (true) or goes far (false). A new gate is near and shows the store's state.
 */
export type PanelGate = {
  subscribe: (listener: () => void) => () => void;
  shown: () => LiveState | null;
  setNear: (near: boolean) => void;
};

export function createPanelGate(): PanelGate {
  let near = true;
  let shown = state;
  const readers = new Set<() => void>();
  let off: (() => void) | null = null;
  // the newest state to the panel's readers, while it is near
  const pass = () => {
    if (!near || shown === state) return;
    shown = state;
    for (const reader of readers) reader();
  };
  return {
    subscribe(listener) {
      readers.add(listener);
      if (!off) {
        // the store is followed while the panel has readers; one that subscribes after a new state (its first render
        // is before its effects) gets it now
        off = subscribeLive(pass);
        pass();
      }
      return () => {
        readers.delete(listener);
        if (!readers.size && off) {
          off();
          off = null;
        }
      };
    },
    shown: () => shown,
    setNear(next) {
      near = next;
      pass();
    },
  };
}

/** The gate of the panel a reader is drawn in (PanelShell provides it); null outside the panels: the store itself. */
export const PanelGateContext = createContext<PanelGate | null>(null);

/** `gate` given (PanelShell's own, or null for the store itself), else the enclosing panel's. */
function useGate(gate: PanelGate | null | undefined): PanelGate | null {
  const inPanel = useContext(PanelGateContext);
  return gate === undefined ? inPanel : gate;
}

/** The live state; null during server rendering and hydration (the server's numbers) and before the first answer. */
export function useLive(gate?: PanelGate | null): LiveState | null {
  const g = useGate(gate);
  return useSyncExternalStore(g ? g.subscribe : subscribeLive, g ? g.shown : getSnapshot, getServerSnapshot);
}

/**
 * One part of the live state, picked by `select` (which returns the same object until that part changes: mergeLive
 * keeps it), so a panel re-renders only when its own numbers change; null on the server, at hydration and before the
 * first answer. Inside a panel, the part of the state the panel shows.
 */
export function useLiveSelect<T>(select: (s: LiveState) => T | null, gate?: PanelGate | null): T | null {
  const g = useGate(gate);
  return useSyncExternalStore(
    g ? g.subscribe : subscribeLive,
    () => {
      const s = g ? g.shown() : state;
      return s ? select(s) : null;
    },
    getServerSnapshot,
  );
}

/** When the live numbers for `source` were read (ms), or null when nothing live keeps that source current. */
export function useLiveAsOf(source: SourceId, gate?: PanelGate | null): number | null {
  const g = useGate(gate);
  // a number snapshot: a panel re-renders only when its own source's time changes
  return useSyncExternalStore(g ? g.subscribe : subscribeLive, () => liveAsOf(g ? g.shown() : state, source), getServerSnapshot);
}

function liveAsOf(s: LiveState | null, source: SourceId): number | null {
  const t = s ? s.asOf[source] : undefined;
  return typeof t === "number" && Number.isFinite(t) ? t : null;
}

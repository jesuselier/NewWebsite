"use client";

import { useSyncExternalStore } from "react";

// The subnet open in the screener's table (its detail row) and its trade costs at 10, 100 and 1,000 τ (the snapshot's
// own pool, lib/hub/tradeCost.ts; TAO hub B4, Dec 15, 2026), for the screener's How to read this. null while no row is
// open or the open row's pool cannot be priced. The server and hydration render none (getServerSnapshot), and nothing
// is stored: a reload starts with every row closed.

export type OpenCost = { netuid: number; tc: readonly [number, number, number] };

const listeners = new Set<() => void>();
let open: OpenCost | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The table's open row (null: none, or no cost); tells every reader only when it changes. */
export function setOpenCost(next: OpenCost | null): void {
  const same = next && open ? next.netuid === open.netuid && next.tc.every((c, i) => c === open!.tc[i]) : next === open;
  if (same) return;
  open = next;
  listeners.forEach((l) => l());
}

/** The open row's costs, or null. */
export function useOpenCost(): OpenCost | null {
  return useSyncExternalStore(
    subscribe,
    () => open,
    () => null,
  );
}

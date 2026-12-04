"use client";

import type { SourceId } from "@/lib/hub/types";
import { useNow } from "../clock";
import { panelState, type PanelState } from "../PanelShell";

/**
 * A secondary source's state at view time, for a chart that degrades in place (BUILD-SPEC section 5, "States"): the
 * TAO price's marks, the multiples' snapshot, the screener's 1H to 1D and 30-day columns. Same clock and bands as
 * PanelShell, so the label and the panel never disagree. asOf null: the server had no data ("unavailable").
 */
export function useSourceState(source: SourceId, asOf: number | null, renderedAt: number): PanelState {
  const now = useNow();
  return panelState(source, asOf, now ?? renderedAt);
}

/** Shown in place of a secondary series: data too old or missing ("expired" or "unavailable"). */
export function isGone(state: PanelState): boolean {
  return state === "expired" || state === "unavailable";
}

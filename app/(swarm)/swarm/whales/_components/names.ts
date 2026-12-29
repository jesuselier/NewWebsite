"use client";

import { useMemo } from "react";
import { addressStart, rawOfAddress } from "@/lib/hub/tape";
import type { WhaleView } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";

const starts = new Map<string, string>();
/** Fifty divisions of a long number each: worked out once a wallet, not at every block for every trade on the screen. */
function startOf(raw: string): string {
  let s = starts.get(raw);
  if (s === undefined) starts.set(raw, (s = `${addressStart(raw)}\u2026`));
  return s;
}

/** What to call a trade's wallet, known by its 32 bytes: the member's own label, its public name, or how its address begins. */
export function useNames(view: Pick<WhaleView, "who">): (raw: string) => string {
  const labels = useLabels();
  const names = useMemo(() => new Map([...Object.entries(view.who).flatMap(([w, x]) => (x.name ? [[w, x.name] as const] : [])), ...Object.entries(labels)].map(([w, name]) => [rawOfAddress(w), name] as const)), [view.who, labels]);
  return (raw) => names.get(raw) ?? startOf(raw);
}

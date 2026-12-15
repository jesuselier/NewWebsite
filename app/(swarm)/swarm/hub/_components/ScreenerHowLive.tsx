"use client";

import { sharePct } from "@/lib/hub/format";
import { COST_SIZES, sizeWords } from "@/lib/hub/tradeCost";
import HowTo, { type HowItem } from "./charts/HowTo";
import { useOpenCost } from "./costStore";

/**
 * The screener's How to read this (Screener.tsx ScreenerHow builds its data lines on the server) with, while a row's
 * detail is open, that subnet's trade costs: a buy of 10, 100 and 1,000 τ against spot, the swap fee in, from the
 * snapshot's own pool (TAO hub B4, Dec 15, 2026; lib/hub/tradeCost.ts). Label and number lines only; without
 * JavaScript, or with no row open, the data lines alone.
 */
export default function ScreenerHowLive({ items }: { items: { term: string; text: string }[] }) {
  const open = useOpenCost();
  const lines: HowItem[] = open ? COST_SIZES.map((s, i) => ({ term: `SN${open.netuid} cost ${sizeWords(s)}`, text: sharePct(open.tc[i]) })) : [];
  return <HowTo items={[...items, ...lines]} />;
}

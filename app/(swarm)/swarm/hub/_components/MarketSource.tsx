"use client";

import { utcClock } from "@/lib/hub/format";
import { useCoinState } from "./coinStore";
import LiveClock from "./LiveClock";
import { useMarketView } from "./viewStore";

/**
 * The crypto heatmap's source line (MarketHeatmap.tsx, next to the data): "Hyperliquid perps" and the newest read's
 * time, as the server renders it and the tiles show; while the Bubbles view shows CoinGecko's coins (Dec 17, 2026),
 * "CoinGecko" and the time of its numbers (the newest last_updated of the coins shown). While CoinGecko's list cannot
 * be read the Bubbles show the perps, and the line says so.
 */
export default function MarketSource({ at }: { at: number }) {
  const view = useMarketView();
  const cg = useCoinState();
  if (view === "bubbles" && cg.status === "ok" && cg.field) return <>CoinGecko, {utcClock(cg.field.asOf)}</>;
  return (
    <>
      Hyperliquid perps, <LiveClock source="marks" at={at} />
    </>
  );
}

"use client";

import { priceText, type ChartSet } from "@/lib/hub/subnetView";
import { RangeBar, Sides } from "./DayBars";
import { useRate, useSay } from "./say";
import { useNow } from "./useNow";

/** On a subnet's page, under its chart: where the price is in its range, and for members what the past day bought and sold. */
export default function SubnetDay({ netuid, usd, tao, server, side }: { netuid: number; usd: ChartSet; tao: ChartSet; server: { tao: number | null; taoUsd: number | null; at: number }; side: { bought: number; sold: number } | null }) {
  const { unit, amount } = useSay(useRate(server));
  const now = useNow(netuid, server);
  const candles = (unit === "usd" ? usd : tao)["90d"];
  if (!candles && !side) return null;
  return (
    <div className="dy">
      <RangeBar candles={candles} now={unit === "usd" ? now.usd : now.tao} p={(v) => priceText(v, unit)} />
      {side ? <Sides {...side} amount={amount} /> : null}
    </div>
  );
}

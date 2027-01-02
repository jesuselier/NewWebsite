"use client";

import { useMemo } from "react";
import { sumText, type SumView } from "@/lib/hub/charts/sumPrices";
import { compactUsd, direction, num, signedPct } from "@/lib/hub/format";
import { liveSum, liveTaoUsd } from "@/lib/hub/live";
import { CANDLE_RANGES, DEFAULT_RANGE, withLive, type RangeKey } from "@/lib/hub/subnetCandles";
import { amountText } from "@/lib/hub/subnetView";
import CandleView from "../../../subnets/_components/CandleView";
import { useSpan } from "../../../subnets/_components/span";
import { useLiveChain, useLiveMids } from "../liveData";
import type { TaoUsd } from "../SubnetDetail";
import StatTiles, { TileUnit } from "./StatTiles";

/** A date under every so many candles, as under a subnet's own (subnets/_components/CandleChart.tsx). */
const EVERY: Record<RangeKey, number> = { "1d": 6, "7d": 12, "30d": 14, "90d": 21 };

/**
 * Sum of subnet prices: its candles, the sum now and what was traded in a day, all three at the chain's newest block
 * (lib/hub/live.ts liveSum). The day's change beside the sum is the same one the 24 hours' chart says.
 * `vol`: the subnet screener's Vol 24H column added up, in TAO.
 */
export default function SumLive({ s, vol, taoUsd }: { s: SumView; vol: number | null; taoUsd: TaoUsd | null }) {
  const now = liveSum(s.now, useLiveChain());
  const usd = liveTaoUsd(taoUsd ? taoUsd.px : null, taoUsd ? taoUsd.at : 0, useLiveMids());
  const ranges = CANDLE_RANGES.filter((r) => s.charts[r.key]);
  const [range, setRange] = useSpan<RangeKey>("sum", DEFAULT_RANGE, ranges.map((r) => r.key));
  const spec = CANDLE_RANGES.find((r) => r.key === range)!;
  const candles = useMemo(() => withLive(s.charts[range], spec.step, now.t, now.sum), [s, range, spec.step, now.t, now.sum]);
  const day = s.opens["1d"] ? now.sum / s.opens["1d"] - 1 : null;
  return (
    <div className="sn sum-cc">
      <CandleView
        name="Sum of subnet prices"
        ranges={ranges.map((r) => ({ ...r, every: EVERY[r.key] }))}
        range={range}
        onRange={setRange}
        candles={candles}
        open={s.opens[range]}
        p={sumText}
        full={(v) => `${sumText(v)} TAO`}
        amount={(v) => amountText(v, "tao")}
        lead={
          <StatTiles
            items={[
              { label: "Now", value: <>{sumText(now.sum)} <TileUnit>τ</TileUnit></>, delta: day === null ? undefined : { text: signedPct(day), dir: direction(day, 2), unit: "24H", room: "+00.00%" } },
              ...(vol === null ? [] : [{ label: "Vol 24H", value: <>{num(vol, 0)} <TileUnit>τ</TileUnit></>, delta: usd !== null && usd > 0 ? { text: compactUsd(vol * usd), dir: "flat" as const } : undefined }]),
            ]}
          />
        }
      />
    </div>
  );
}

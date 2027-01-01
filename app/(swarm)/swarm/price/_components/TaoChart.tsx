"use client";

import { useMemo } from "react";
import { usdPrice } from "@/lib/hub/format";
import { withLive } from "@/lib/hub/subnetCandles";
import { amountText } from "@/lib/hub/subnetView";
import { TAO_RANGES, withBars, type PriceView, type TaoRange } from "@/lib/hub/taoPrice";
import CandleView from "../../subnets/_components/CandleView";
import { useSpan } from "../../subnets/_components/span";
import { useTao } from "./useTao";

/** TAO's candlesticks, from the last 24 hours to everything since March 2023, the open candle at the price now. */
export default function TaoChart({ view }: { view: PriceView }) {
  const ranges = TAO_RANGES.filter((r) => view.charts[r.key]);
  const [range, setRange] = useSpan<TaoRange>("tao", "30d", ranges.map((r) => r.key));
  const now = useTao(view);
  const step = TAO_RANGES.find((r) => r.key === range)!.step;
  const candles = useMemo(() => withLive(withBars(view.charts[range], step, now.bars), step, now.at, now.usd), [view, range, step, now.bars, now.at, now.usd]);
  if (!ranges.length) return null;
  const { day, week, month } = view.ago;
  const open = range === "1d" ? day : range === "7d" ? week : range === "30d" ? month : null;
  return <CandleView name="TAO" ranges={ranges} range={range} onRange={setRange} candles={candles} open={open} p={usdPrice} full={usdPrice} amount={(v) => amountText(v, "usd")} />;
}

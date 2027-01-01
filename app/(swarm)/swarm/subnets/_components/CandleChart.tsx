"use client";

import { useMemo } from "react";
import { CANDLE_RANGES, DEFAULT_RANGE, withLive, type RangeKey } from "@/lib/hub/subnetCandles";
import { amountText, priceText, type ChartSet, type Opens, type Unit } from "@/lib/hub/subnetView";
import CandleView from "./CandleView";
import Pick from "./Pick";
import { useSpan } from "./span";
import { setUnit, useUnit } from "./unit";
import { useNow } from "./useNow";

const UNITS = [
  { key: "usd", label: "$" },
  { key: "tao", label: "TAO" },
] as const;

/** A date under every so many candles: 6 hours, 2 days, a week and 3 weeks apart. */
const EVERY: Record<RangeKey, number> = { "1d": 6, "7d": 12, "30d": 14, "90d": 21 };

/**
 * One subnet's candlesticks (Jesus, Dec 26, 2026: "use actual candlesticks"): four ranges, dollars or TAO, what was
 * traded under them, and the open candle moving with the live price. Drawn by CandleView.tsx.
 */
export default function CandleChart({ netuid, name, usd, tao, opens, server, since, openDay }: { netuid: number; name: string; usd: ChartSet; tao: ChartSet; opens: { usd: Opens; tao: Opens }; server: { tao: number | null; taoUsd: number | null; at: number }; since: string; openDay: string | null | undefined }) {
  const hasUsd = CANDLE_RANGES.some((r) => usd[r.key]);
  const unit: Unit = useUnit(hasUsd);
  const set = unit === "usd" ? usd : tao;
  // only the ranges it has a chart for; the others would be the same few candles, or none
  const ranges = CANDLE_RANGES.filter((r) => tao[r.key]);
  const has = ranges.map((r) => r.key);
  const [range, setRange] = useSpan<RangeKey>("net", has.includes(DEFAULT_RANGE) ? DEFAULT_RANGE : (has.at(-1) ?? DEFAULT_RANGE), has);
  const now = useNow(netuid, server);
  const spec = CANDLE_RANGES.find((r) => r.key === range)!;
  const price = unit === "usd" ? now.usd : now.tao;

  const candles = useMemo(() => withLive(set[range], spec.step, now.at, price), [set, range, price, now.at, spec.step]);

  if (!ranges.length) {
    return (
      <div className="cc cc-empty">
        {openDay === null ? (
          <>
            <p>Trading in {name} has not opened yet.</p>
            <p>It joined Bittensor on {since}. Its price and chart show here once people can buy it.</p>
          </>
        ) : (
          <>
            <p>{name} is too new for a chart.</p>
            <p>Trading opened on {openDay ?? since}, and a candlestick chart needs a few more hours of prices.</p>
          </>
        )}
      </div>
    );
  }

  return (
    <CandleView
      key={unit}
      name={name}
      ranges={ranges.map((r) => ({ ...r, every: EVERY[r.key] }))}
      range={range}
      onRange={setRange}
      candles={candles}
      open={opens[unit][range]}
      p={(v) => priceText(v, unit, true)}
      full={(v) => priceText(v, unit)}
      amount={(v) => amountText(v, unit)}
      aside={hasUsd ? <Pick label="Prices in" value={unit} options={UNITS} onPick={setUnit} /> : null}
    >
      {openDay ? <p className="cc-young">Trading in {name} opened on {openDay}, so there is no longer chart yet.</p> : null}
    </CandleView>
  );
}

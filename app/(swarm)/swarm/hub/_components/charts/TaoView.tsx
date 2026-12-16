"use client";

import { useState } from "react";
import { TAO_DEFAULT_RANGE, TAO_RANGES, type TaoRange } from "@/lib/hub/candles";
import { TAO_BTC_DEFAULT, TAO_BTC_RANGES, taoBtcDown } from "@/lib/hub/charts/taoBtc";
import type { SourceId } from "@/lib/hub/types";
import { pickTaoView, useTaoView, type TaoCur } from "../taoViewStore";
import ChartPanel, { type ChartPanelProps } from "./ChartPanel";
import Seg from "./Seg";
import TaoBtc, { type TaoBtcProps } from "./TaoBtc";
import TaoPrice, { type TaoPriceProps } from "./TaoPrice";

/** A view's own props: the range is the panel's, kept here. */
type Own<P> = Omit<P, "range" | "onRange">;

/** The range a view shows: the panel's one when that view has it, else the view's default. */
function carried<R extends string>(range: string, ranges: readonly R[], fallback: R): R {
  return (ranges as readonly string[]).includes(range) ? (range as R) : fallback;
}

/**
 * The TAO price panel's USD or BTC switch (Jesus, Dec 16, 2026: "Tao vs btc on mobile and desktop should be a toggle in
 * Tao price section instead of having its own section"), in the panel's header right after its title, at every width
 * (charts-bittensor.css .tao-sw). The hub's segmented control, as Supply's τ or $ and the heatmaps' Tiles or Bubbles:
 * USD by default. Without JavaScript it shows USD alone as a state label, as every switch in the section does. BTC is
 * disabled when the BTC closes are missing (its ratio needs them), with the reason as the switch's title.
 */
export function TaoSwitch({ btc }: { btc: boolean }) {
  const chosen = useTaoView();
  const cur: TaoCur = chosen === "btc" && btc ? "btc" : "usd";
  return (
    <div className="tao-sw" title={btc ? undefined : taoBtcDown(true, false)}>
      <Seg
        label="Price in"
        options={[
          { value: "usd", label: "USD" },
          { value: "btc", label: "BTC", disabled: !btc },
        ]}
        value={cur}
        onChange={pickTaoView}
      />
    </div>
  );
}

/**
 * The TAO price panel (ChartPanel), its age note following the view shown: TAO's candles in USD; in BTC, whichever of
 * TAO's candles and BTC's closes turns clearly old first, with that read's time (`btcAge`: lib/hub/charts/taoBtc.ts
 * taoBtcAge, the B2 review of TAO vs BTC: while the BTC refresh fails the ratio's history, 200D average and stats stop
 * at BTC's last day, so the note must not follow TAO alone there). Null without the BTC view.
 */
export function TaoShell({ btcAge, ...props }: ChartPanelProps & { btcAge: { source: SourceId; asOf: number } | null }) {
  const view = useTaoView();
  const age = view === "btc" && btcAge ? btcAge : null;
  return <ChartPanel {...props} source={age ? age.source : props.source} asOf={age ? age.asOf : props.asOf} />;
}

/**
 * The TAO price panel's body: the USD view (TaoPrice.tsx: TAO in US dollars, its candles, the 50D and 200D averages) or
 * the BTC view (TaoBtc.tsx: TAO/BTC, the panel TAO vs BTC was until Dec 16, 2026), each with its own five tiles, key,
 * chart, table and How to read this, and both following Hyperliquid's live mids. One range for both (30D, 90D, 1Y, ALL,
 * opening on 1Y): the one picked in a view is the other's when it switches. Only the view shown is rendered, so the
 * server HTML holds the USD view alone and the page keeps one figure, one table and one How to read this. Each view sits
 * in a box of its own (display: contents, so the figure's layout is the panel's) whose class scopes its CSS: tao-p for
 * USD, tb-p for BTC (each its panel's class before the merge).
 */
export default function TaoView({ usd, btc }: { usd: Own<TaoPriceProps>; btc: Own<TaoBtcProps> | null }) {
  const chosen = useTaoView();
  const [range, setRange] = useState<TaoRange>(TAO_DEFAULT_RANGE);
  if (chosen === "btc" && btc) {
    return (
      <div className="tao-v tb-p" data-v="btc">
        <TaoBtc {...btc} range={carried(range, TAO_BTC_RANGES, TAO_BTC_DEFAULT)} onRange={setRange} />
      </div>
    );
  }
  return (
    <div className="tao-v tao-p" data-v="usd">
      <TaoPrice {...usd} range={carried(range, TAO_RANGES, TAO_DEFAULT_RANGE)} onRange={setRange} />
    </div>
  );
}

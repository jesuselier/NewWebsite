"use client";

import { useMemo, useState } from "react";
import { TAO_DEFAULT_RANGE, type TaoRange } from "@/lib/hub/candles";
import { taoBtcDown, taoBtcFromDays, type TaoBtcWire } from "@/lib/hub/charts/taoBtc";
import type { SourceId } from "@/lib/hub/types";
import { BTC_ANCHORS, pickTaoView, useTaoView, type TaoCur } from "../taoViewStore";
import ChartPanel, { type ChartPanelProps } from "./ChartPanel";
import Seg from "./Seg";
import TaoBtc, { type TaoBtcProps } from "./TaoBtc";
import TaoPrice, { type TaoPriceProps } from "./TaoPrice";

/** A view's own props: the range is the panel's, kept here (and the USD view's note on a BTC view that cannot show). */
type Own<P> = Omit<P, "range" | "onRange" | "btcDown">;

/**
 * The TAO price panel's USD or BTC switch (Jesus, Dec 16, 2026: "Tao vs btc on mobile and desktop should be a toggle in
 * Tao price section instead of having its own section"), in the panel's header right after its title, at every width
 * (charts-bittensor.css .tao-sw). The hub's segmented control, as Supply's τ or $ and the heatmaps' Tiles or Bubbles:
 * USD by default. Without JavaScript it shows USD alone as a state label, as every switch in the section does. BTC is
 * disabled when the BTC closes are missing (its ratio needs them), with the reason as the switch's title for a pointer
 * and as a line of the USD view's How to read this for everyone else (TaoView).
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
 * at BTC's last day, so the note must not follow TAO alone there). Null without the BTC view. The old TAO vs BTC and
 * TAO perp anchors (BTC_ANCHORS) are kept at the panel's top (PanelShell `aliases`), so a shared link to either
 * lands here at once, before the page runs, on a slow phone and without JavaScript too (the fix review of Dec 16,
 * 2026: with no element of that id only HashLanding moved the page, and only in its first 5 seconds).
 */
export function TaoShell({ btcAge, ...props }: ChartPanelProps & { btcAge: { source: SourceId; asOf: number } | null }) {
  const view = useTaoView();
  const age = view === "btc" && btcAge ? btcAge : null;
  return <ChartPanel {...props} aliases={BTC_ANCHORS} source={age ? age.source : props.source} asOf={age ? age.asOf : props.asOf} />;
}

/**
 * The TAO price panel's body: the USD view (TaoPrice.tsx: TAO in US dollars, its candles, the 50D and 200D averages) or
 * the BTC view (TaoBtc.tsx: TAO/BTC, the panel TAO vs BTC was until Dec 16, 2026), each with its own five tiles, key,
 * chart, table and How to read this, and both following Hyperliquid's live mids. One range for both (30D, 90D, 1Y, ALL,
 * opening on 1Y; both views have the same four, lib/hub/charts/taoBtc.ts TAO_BTC_RANGES): the one picked in a view is
 * the other's when it switches. Without the BTC view (`btc` null: BTC's closes missing) the USD view's How to read this
 * says why (`btcDown`, the switch's disabled BTC option's reason). Only the view shown is rendered, so the server HTML
 * holds the USD view alone and the page keeps one figure, one table and one How to read this. Each view sits in a box
 * of its own (display: contents, so the figure's layout is the panel's) whose class scopes its CSS: tao-p for USD, tb-p
 * for BTC (each its panel's class before the merge). The BTC view's TAO closes come from the USD view's own days
 * (Dec 20, 2026: taoBtcFromDays, the server's rows, never the live ones), so the page sends them once.
 */
export default function TaoView({ usd, btc }: { usd: Own<TaoPriceProps>; btc: (Own<Omit<TaoBtcProps, "series">> & { series: TaoBtcWire }) | null }) {
  const chosen = useTaoView();
  const [range, setRange] = useState<TaoRange>(TAO_DEFAULT_RANGE);
  const wire = btc ? btc.series : null;
  const series = useMemo(() => (wire ? taoBtcFromDays(wire, usd.t0, usd.days) : null), [wire, usd.t0, usd.days]);
  if (chosen === "btc" && btc && series) {
    return (
      <div className="tao-v tb-p" data-v="btc">
        <TaoBtc {...btc} series={series} range={range} onRange={setRange} />
      </div>
    );
  }
  return (
    <div className="tao-v tao-p" data-v="usd">
      <TaoPrice {...usd} range={range} onRange={setRange} btcDown={btc ? undefined : taoBtcDown(true, false)} />
    </div>
  );
}

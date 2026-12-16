"use client";

import { useCallback, useMemo } from "react";
import {
  TAO_BTC_KEYS,
  TAO_BTC_RANGES,
  TAO_BTC_SOURCE,
  avgDrawn,
  coef,
  layoutTaoBtc,
  rangePoints,
  ratioDays,
  ratioText,
  satsText,
  taoBtcAnswer,
  taoBtcHow,
  taoBtcSource,
  taoBtcStats,
  taoBtcTable,
  volText,
  type TaoBtcRange,
  type TaoBtcSeries,
} from "@/lib/hub/charts/taoBtc";
import { SOURCE_EARLY } from "@/lib/hub/charts/taoPrice";
import { direction, signedPct } from "@/lib/hub/format";
import { liveTaoBtc, type PairNow } from "@/lib/hub/live";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import Seg from "./Seg";
import SourceLine from "./SourceLine";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";

export type TaoBtcProps = {
  /** The completed UTC days both cached daily series have (lib/hub/charts/taoBtc.ts taoBtcSeries). */
  series: TaoBtcSeries;
  /** TAO and BTC now: Hyperliquid's mids in the marks the server read (with each one's price 24 hours ago), or null
   * without them. The live mids replace them once newer (lib/hub/live.ts liveTaoBtc). */
  now: PairNow | null;
  /** The panel's title: the svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
  /** The range shown, and the toggle's setter: the panel's one range, kept across its USD and BTC views (TaoView.tsx). */
  range: TaoBtcRange;
  onRange: (range: TaoBtcRange) => void;
};

const RANGE_OPTIONS = TAO_BTC_RANGES.map((r) => ({ value: r, label: r }));

/** A change's colour, none when it rounds to 0 at the shown decimals. */
function tone(x: number | null, decimals: number): "up" | "down" | undefined {
  if (x === null) return undefined;
  const d = direction(x, decimals);
  return d === "flat" ? undefined : d;
}

/** A live value's room: the served text's width, its digits as 0s and a minus as the wider plus. */
function room(text: string): string {
  return text.replace(/\d/g, "0").replace(/^-/, "+");
}

/**
 * TAO vs BTC (Dec 14, 2026), the BTC view of the TAO price panel since Dec 16, 2026 (a panel of its own before; its USD
 * view is TaoPrice.tsx), dashboard style: five stat tiles (TAO/BTC now with its sats and 24H chip; the ratio's
 * change since the UTC close 7 and 30 days before today and since Dec 31; the ratio against its 200D average; the 30D
 * correlation of daily log returns with its beta; the 30D volatility of TAO, with BTC's under it), then the key, the
 * source line and the range toggle (30D, 90D, 1Y, ALL, opening on 1Y) in one row (on phones the toggle sits under the
 * chart), then the figure: the daily ratio and its 200D average (90D, 1Y and ALL), today's point at the live mids. The
 * TAO price panel's rhythm, ranges and default (Jesus, Dec 15, 2026: "tao price & tao vs btc should be the same"). The tiles that read the price now (TAO/BTC, the changes, vs 200D avg) follow Hyperliquid's
 * live mids every few seconds; correlation, beta and volatility are of completed days only and never move between
 * refreshes. Never gold.
 */
export default function TaoBtc(props: TaoBtcProps) {
  const hl = useLiveMids();
  const pair = useMemo(() => liveTaoBtc(props.now, hl), [props.now, hl]);
  const days = useMemo(() => ratioDays(props.series), [props.series]);
  const stats = useMemo(() => taoBtcStats(days, pair), [days, pair]);
  // the server's own numbers: the room every live value keeps, so a tick never widens a tile or moves its chip
  const served = useMemo(() => taoBtcStats(days, props.now), [days, props.now]);
  const { range, onRange } = props;
  const points = useMemo(() => rangePoints(days, stats, range), [days, stats, range]);
  // the 200D average's line, key, crosshair row and table column on 90D, 1Y and ALL, as TAO price's averages
  const avg = avgDrawn(range);
  const layout = useCallback((w: number) => layoutTaoBtc(points, w, avg), [points, avg]);
  const answer = useMemo(() => taoBtcAnswer(points, stats, range), [points, stats, range]);
  const table = useMemo(() => taoBtcTable(points, range), [points, range]);
  const how = useMemo(() => taoBtcHow(days, stats), [days, stats]);
  const now = stats.now;
  const ch24 = now && now.ch24 !== null && Number.isFinite(now.ch24) ? now.ch24 : null;
  const w30 = stats.windows[30];
  const ratioRoom = served.now ? room(ratioText(served.now.r, 4)) : null;
  const vsRoom = served.vsAvg !== null ? room(signedPct(served.vsAvg, 2)) : null;
  const seg = <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={onRange} />;
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            {
              label: "TAO/BTC",
              value: now ? ratioText(now.r, 4) : null,
              room: now && ratioRoom ? [ratioRoom] : undefined,
              delta: ch24 !== null ? { text: signedPct(ch24, 2), unit: "24H", room: "+00.00%", dir: direction(ch24, 2) } : undefined,
              sub: now ? satsText(now.r) : undefined,
            },
            {
              label: "Ratio change",
              value: null,
              cols: stats.changes.map((c) => ({ key: c.key, value: c.change !== null ? signedPct(c.change, 1) : null, tone: tone(c.change, 1) })),
              // a split tile shows its keys in place of its label: the line under them says what changed
              sub: "TAO/BTC change",
            },
            {
              label: "vs 200D avg",
              value: stats.vsAvg !== null ? signedPct(stats.vsAvg, 2) : null,
              room: stats.vsAvg !== null && vsRoom ? [vsRoom] : undefined,
              tone: tone(stats.vsAvg, 2),
              // the ratio's own 4 significant digits, as the TAO/BTC tile (final review fixes, Dec 15, 2026: 0.0032172)
              sub: stats.avg !== null ? `${ratioText(stats.avg, 4)} BTC` : undefined,
            },
            { label: "Correlation 30D", short: "Corr 30D", value: w30 ? coef(w30.corr) : null, sub: w30 ? `beta ${coef(w30.beta)}` : undefined },
            // TAO's over BTC's: one label on top, as every other tile (a split tile would show only "TAO" and "BTC").
            // Phones (final review fixes, Dec 15, 2026): "Volatility 30D" took two lines and "TAO" a line of its own,
            // pushing Ratio change's values under their keys; the short label fits one line and the unit, which does
            // not fit beside "90%" in an 81 px tile, is for screen readers there (charts-bittensor.css .tb-p .tile-u)
            {
              label: "Volatility 30D",
              short: "Vol 30D",
              value: w30 ? (
                <>
                  {volText(w30.volTao)} <TileUnit>TAO</TileUnit>
                </>
              ) : null,
              sub: w30 ? `BTC ${volText(w30.volBtc)}` : undefined,
            },
          ]}
        />
      </div>
      {/* one row, as TAO price's: the key, the source line (TAO DCA's words and place: "MEXC spot, then Hyperliquid perp"
          when the range starts on the seed's days) and, from a 600 px panel, the range toggle at its right. The row keeps
          its size at every range: on 30D, where the 200D is not drawn, its key keeps its place unseen (data-avg,
          charts-bittensor.css), and the source line is as wide as its longer words */}
      <div className="c-bar tb-bar" data-avg={avg ? undefined : "off"}>
        <Legend
          label="Key"
          items={[
            { label: TAO_BTC_KEYS.ratio, key: "price", shape: "line" },
            { label: TAO_BTC_KEYS.avg, key: "ref", shape: "line" },
          ]}
        />
        <div className="tao-end">
          <SourceLine text={taoBtcSource(points)} words={[SOURCE_EARLY, TAO_BTC_SOURCE]} />
          <div className="ctrls tb-ctl-top">{seg}</div>
        </div>
      </div>
      {/* in TAO price's wrapper, which the open table view hides (hub.css): the view's own box (TaoView.tsx) is between
          the figure and the panel's body */}
      <div className="tao-wrap">
        <ChartFigure id="tb-f" question={props.title} answer={answer} layout={layout} design="full" className="bt-ts" focusStart="last" />
      </div>
      {/* phones: the range buttons under the chart, so the plot starts sooner (one of the two shows, by the panel's
          width: charts-bittensor.css) */}
      <div className="ctrls tb-ctl-under">{seg}</div>
      <ChartMore
        how={<HowTo items={how} />}
        table={<TableView caption={table.caption} columns={table.columns} rows={table.rows} />}
      />
    </>
  );
}

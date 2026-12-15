"use client";

import { useCallback, useMemo, useState } from "react";
import {
  ETH_BTC_DEFAULT,
  ETH_BTC_KEYS,
  ETH_BTC_UNIT,
  ethBtcAnswer,
  ethBtcHow,
  ethBtcStats,
  ethBtcTable,
  ethRangePoints,
  ethRatioDays,
  ethRatioText,
  layoutEthBtc,
  liveEthBtc,
  volText,
  type EthBtcSeries,
  type EthNow,
} from "@/lib/hub/charts/ethBtc";
import { SENTIMENT_RANGES, type SentimentRange } from "@/lib/hub/charts/sentiment";
import { DAY_MS } from "@/lib/hub/candles";
import { direction, signedPct, usdPrice, utcDay } from "@/lib/hub/format";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import Seg from "./Seg";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";

export type EthBtcViewProps = {
  /** The completed UTC days both daily reads have (lib/hub/charts/ethBtc.ts ethBtcSeries). */
  series: EthBtcSeries;
  /** ETH and BTC now: Hyperliquid's mids in the marks the server read (each with its mark 24 hours ago), or null. The
   * live mids replace them once newer (liveEthBtc). */
  now: EthNow | null;
  /** The svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
};

const RANGE_OPTIONS = SENTIMENT_RANGES.map((r) => ({ value: r, label: r }));

/** A change's colour, none when it rounds to 0 at the shown decimals. */
function tone(x: number | null, decimals: number): "up" | "down" | undefined {
  if (x === null) return undefined;
  const d = direction(x, decimals);
  return d === "flat" ? undefined : d;
}

/** A change's decimals in the split tile: one, none from 100% (so "+123%" keeps the width of "+12.3%"). */
function changeDecimals(x: number | null): number {
  return x !== null && Math.abs(x) >= 1 ? 0 : 1;
}

/** A live value's room: the served text's width, its digits as 0s and a minus as the wider plus. */
function room(text: string): string {
  return text.replace(/\d/g, "0").replace(/^-/, "+");
}

/**
 * ETH/BTC (Dec 15, 2026), the Fear & Greed panel's third view, dashboard style: five tiles (the ratio now with its 24H
 * chip and ETH's USD price; its change since the UTC close 30 and 365 days before today; the ratio against its
 * 200D average; how far it is from its highest daily ratio of the past year; ETH's 30D volatility with BTC's under
 * it), then the keys with the unit and the range toggle (3M, 1Y, ALL, as the Fear & Greed chart's), then the figure:
 * the daily ratio and its 200D average, today's point at the live mids. The tiles that read the price now follow
 * Hyperliquid's live mids every few seconds; the high and the volatility are of completed days only. Never gold.
 */
export default function EthBtcView(props: EthBtcViewProps) {
  const hl = useLiveMids();
  const pair = useMemo(() => liveEthBtc(props.now, hl), [props.now, hl]);
  const days = useMemo(() => ethRatioDays(props.series), [props.series]);
  const stats = useMemo(() => ethBtcStats(days, pair), [days, pair]);
  // the server's own numbers: the room every live value keeps, so a tick never widens a tile or moves its chip
  const served = useMemo(() => ethBtcStats(days, props.now), [days, props.now]);
  const [range, setRange] = useState<SentimentRange>(ETH_BTC_DEFAULT);
  const points = useMemo(() => ethRangePoints(days, stats, range), [days, stats, range]);
  const layout = useCallback((w: number) => layoutEthBtc(points, w), [points]);
  const answer = useMemo(() => ethBtcAnswer(points, stats, range), [points, stats, range]);
  const table = useMemo(() => ethBtcTable(points, range), [points, range]);
  const how = useMemo(() => [...ethBtcHow(days, stats), { term: "Macro", text: "Fed and BLS schedules, Eastern times in UTC" }], [days, stats]);
  const now = stats.now;
  const ch24 = now && now.ch24 !== null && Number.isFinite(now.ch24) ? now.ch24 : null;
  const ratioRoom = served.now ? room(ethRatioText(served.now.r, 4)) : null;
  const vsRoom = served.vsAvg !== null ? room(signedPct(served.vsAvg, 2)) : null;
  const highRoom = served.fromHigh !== null ? room(signedPct(served.fromHigh, 1)) : null;
  const high = stats.high;
  const vol = stats.vol;
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            {
              label: "ETH/BTC",
              value: now ? ethRatioText(now.r, 4) : null,
              room: now && ratioRoom ? [ratioRoom] : undefined,
              delta: ch24 !== null ? { text: signedPct(ch24, 2), unit: "24H", room: "+00.00%", dir: direction(ch24, 2) } : undefined,
              sub: now ? `ETH ${usdPrice(now.pair.eth)}` : undefined,
            },
            {
              label: "Ratio change",
              value: null,
              cols: stats.changes.map((c) => {
                const dp = changeDecimals(c.change);
                return { key: c.key, value: c.change !== null ? signedPct(c.change, dp) : null, tone: tone(c.change, dp) };
              }),
              // a split tile shows its keys in place of its label: the line under them says what changed
              sub: "ETH/BTC change",
            },
            {
              label: "vs 200D avg",
              value: stats.vsAvg !== null ? signedPct(stats.vsAvg, 2) : null,
              room: stats.vsAvg !== null && vsRoom ? [vsRoom] : undefined,
              tone: tone(stats.vsAvg, 2),
              sub: stats.avg !== null ? `${ethRatioText(stats.avg, 4)} BTC` : undefined,
            },
            {
              label: "From 1Y high",
              short: "From high",
              value: stats.fromHigh !== null ? signedPct(stats.fromHigh, 1) : null,
              room: stats.fromHigh !== null && highRoom ? [highRoom] : undefined,
              tone: tone(stats.fromHigh, 1),
              sub: high ? `${ethRatioText(high.r, 4)}, ${utcDay(high.day * DAY_MS)}` : undefined,
            },
            {
              label: "Volatility 30D",
              short: "Vol 30D",
              value: vol ? (
                <>
                  {volText(vol.eth)} <TileUnit>ETH</TileUnit>
                </>
              ) : null,
              sub: vol ? `BTC ${volText(vol.btc)}` : undefined,
            },
          ]}
        />
      </div>
      <div className="c-bar">
        <Legend
          label="Key"
          items={[
            { label: ETH_BTC_KEYS.ratio, key: "price", shape: "line" },
            { label: ETH_BTC_KEYS.avg, key: "ref", shape: "line" },
          ]}
        />
        <div className="snt-capbar">
          <p className="c-unit snt-cap">{ETH_BTC_UNIT}</p>
          <div className="ctrls">
            <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
          </div>
        </div>
      </div>
      <ChartFigure id="snt-ef" question={props.title} answer={answer} layout={layout} design="full" className="snt-ts" focusStart="last" />
      <ChartMore
        how={<HowTo items={how} />}
        table={<TableView caption={table.caption} columns={table.columns} rows={table.rows} />}
      />
    </>
  );
}

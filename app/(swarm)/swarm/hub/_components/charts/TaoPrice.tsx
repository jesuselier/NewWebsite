"use client";

import { useCallback, useMemo, useState } from "react";
import { DAY_MS, TAO_DEFAULT_RANGE, TAO_RANGES, sliceRange, type TaoRange } from "@/lib/hub/candles";
import { RANGE_WORDS, layoutTaoPrice, taoAnswer, taoTableRows, taoTiles, utcDate } from "@/lib/hub/charts/taoPrice";
import { direction, num, signedPct, usdPrice } from "@/lib/hub/format";
import type { Candle } from "@/lib/hub/types";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore, type HowItem } from "./HowTo";
import Seg from "./Seg";
import StatTiles from "./StatTiles";
import TableView from "./TableView";
import { useSourceState } from "./useSourceState";

/** A day as sent to the browser: [days since the first candle, open, high, low, close, volume in whole TAO]. */
export type TaoDay = [d: number, o: number, h: number, l: number, c: number, v: number];

export type TaoPriceProps = {
  /** The first candle's open time (ms, UTC midnight). */
  t0: number;
  /** Every daily candle since listing, oldest first, its time as days after t0 (saves 9 KB of props). */
  days: TaoDay[];
  /** The last candle is today's and still open. */
  partial: boolean;
  /** The first halving (lib/hub/bittensor.ts FIRST_HALVING): its block and time, drawn at 1Y and ALL. */
  halving: { ts: number; block: number };
  /** Hyperliquid's TAO mark (hub-marks-v1): "Now" and its 24h change, or null when the server had none. */
  mark: { px: number; change24h: number | null; asOf: number } | null;
  renderedAt: number;
  /** The panel's title: the svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
};

const RANGE_OPTIONS = TAO_RANGES.map((r) => ({ value: r, label: r }));

/**
 * TAO price (BUILD-SPEC 7.5), dashboard style: three stat tiles (Now with its 24h chip, the range's change in its
 * direction's colour, the range's highest trade) with the range toggle on their row, then the figure, nothing under
 * it. The info and table icons in the header open "How to read this" (data lines) and the table under the plot, both
 * for the selected range. The tiles follow the range (they are rendered here, not by the server section). "Now" reads
 * the marks (a secondary source): muted with a muted chip while stale, n/a once too old; the candles still draw.
 * Never gold.
 */
export default function TaoPrice(props: TaoPriceProps) {
  const { t0, days, partial, halving } = props;
  const halvingTs = halving.ts;
  const candles = useMemo<Candle[]>(() => days.map(([d, o, h, l, c, v]) => [t0 + d * DAY_MS, o, h, l, c, v]), [t0, days]);
  const [range, setRange] = useState<TaoRange>(TAO_DEFAULT_RANGE);
  const markState = useSourceState("marks", props.mark ? props.mark.asOf : null, props.renderedAt);
  const slice = useMemo(() => sliceRange(candles, range), [candles, range]);
  const answer = useMemo(() => taoAnswer(candles, range), [candles, range]);
  const tiles = useMemo(() => taoTiles(candles, range), [candles, range]);
  const layout = useCallback((w: number) => layoutTaoPrice({ candles, range, halving: { ts: halvingTs }, partial }, w), [candles, range, halvingTs, partial]);
  const rows = useMemo(() => taoTableRows(candles, range, partial), [candles, range, partial]);
  const n = slice.length;
  const halvingIn = n > 0 && halvingTs >= slice[0][0] && halvingTs < slice[n - 1][0] + DAY_MS;
  const words = RANGE_WORDS[range];
  const live = props.mark && (markState === "fresh" || markState === "stale") ? props.mark : null;
  const stale = markState !== "fresh";
  const ch24 = live && live.change24h !== null && Number.isFinite(live.change24h) ? live.change24h : null;
  const change = tiles ? direction(tiles.change, 1) : "flat";
  const how: HowItem[] = [
    {
      term: "Candles",
      text: (
        <>
          <span className="num">{num(candles.length)}</span> days since {candles.length ? utcDate(candles[0][0]) : "n/a"}
        </>
      ),
    },
    { term: "Range", text: `${num(n)} days${partial ? ", last one open" : ""}` },
    ...(halvingIn
      ? [
          {
            term: "Halving",
            text: (
              <>
                block <span className="num">{num(halving.block)}</span>, {utcDate(halving.ts)}
              </>
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            {
              label: "Now",
              value: live ? <span className={stale ? "tao-stale" : undefined}>{usdPrice(live.px)}</span> : null,
              // the 24h chip is muted (no direction colour) while the mark is stale, as the value is
              delta: ch24 !== null ? { text: `${signedPct(ch24, 2)} 24h`, dir: stale ? "flat" : direction(ch24, 2) } : undefined,
            },
            { label: words.change, value: tiles ? signedPct(tiles.change, 1) : null, tone: change === "flat" ? undefined : change },
            { label: words.high, value: tiles ? usdPrice(tiles.high) : null },
          ]}
        />
        <div className="ctrls">
          <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
        </div>
      </div>
      <div className="tao-wrap">
        <ChartFigure id="tao-f" question={props.title} answer={answer} layout={layout} design="full" className="bt-ts" focusStart="last" />
      </div>
      <ChartMore
        how={<HowTo items={how} />}
        table={
          <TableView
            caption={`TAO daily prices in US dollars and volume in TAO, ${words.table}, newest first`}
            columns={[{ label: "Day (UTC)" }, { label: "Open", numeric: true }, { label: "High", numeric: true }, { label: "Low", numeric: true }, { label: "Close", numeric: true }, { label: "Volume TAO", numeric: true }]}
            rows={rows}
          />
        }
      />
    </>
  );
}

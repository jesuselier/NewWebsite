"use client";

import { useCallback, useMemo, useState } from "react";
import { DAY_MS, TAO_DEFAULT_RANGE, TAO_RANGES, sliceRange, type TaoRange } from "@/lib/hub/candles";
import { RANGE_WORDS, layoutTaoPrice, taoAnswer, taoTableRows, taoTiles, utcDate } from "@/lib/hub/charts/taoPrice";
import { direction, num, signedPct, usdPrice } from "@/lib/hub/format";
import { monthOpenAt, monthOpens, changeFrom } from "@/lib/hub/cycle";
import { liveTaoDays, liveTaoMark, type TaoMark } from "@/lib/hub/live";
import type { Candle } from "@/lib/hub/types";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore, type HowItem } from "./HowTo";
import Seg from "./Seg";
import StatTiles from "./StatTiles";
import TableView from "./TableView";

/** A day as sent to the browser: [days since the first candle, open, high, low, close, volume in whole TAO]. */
export type TaoDay = [d: number, o: number, h: number, l: number, c: number, v: number];

export type TaoPriceProps = {
  /** The first candle's open time (ms, UTC midnight). */
  t0: number;
  /** Every daily candle since listing, oldest first, its time as days after t0 (saves 9 KB of props). */
  days: TaoDay[];
  /** The last candle is today's and still open. */
  partial: boolean;
  /** When the candles were read (ms): live mids read after it move today's open candle. */
  asOf: number;
  /** The first halving (lib/hub/bittensor.ts FIRST_HALVING): its block and time, drawn at 1Y and ALL. */
  halving: { ts: number; block: number };
  /** Hyperliquid's TAO mark (hub-marks-v3), the last one read at any age: "Now" and its 24h change (with the mark 24
   * hours ago it is measured from), or null when the server has never had one. The live TAO mid replaces it once
   * newer (lib/hub/live.ts liveTaoMark). */
  mark: TaoMark | null;
  /** The panel's title: the svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
};

const RANGE_OPTIONS = TAO_RANGES.map((r) => ({ value: r, label: r }));

/**
 * TAO price (BUILD-SPEC 7.5), dashboard style: four stat tiles (Now with its 24h chip, the range's change in its
 * direction's colour, the range's highest trade, and This month: Now against the open of this UTC month's first daily
 * candle, lib/hub/cycle.ts) with the range toggle on their row (on phones under the chart), then the figure. The info
 * and table icons in the header open "How to read this" (data lines) and the table under the plot, both for the
 * selected range. The tiles follow the range (they are rendered here, not by the server section). "Now" reads
 * the marks (a secondary source): the last mark the server has, at any age, in text colour with its 24h chip in its
 * direction's colour (never dimmed or muted for its age; n/a only when there has never been one), then Hyperliquid's
 * live mid every few seconds, which also moves today's open candle (its close, and its high or low when the mid
 * passes them). Never gold.
 */
export default function TaoPrice(props: TaoPriceProps) {
  const { t0, partial, halving } = props;
  // Now and today's open candle at the live mid, once one is newer than the server's reads
  const hl = useLiveMids();
  const days = useMemo(() => liveTaoDays(props.days, t0, partial, props.asOf, hl), [props.days, t0, partial, props.asOf, hl]);
  const live = useMemo(() => liveTaoMark(props.mark, hl), [props.mark, hl]);
  const halvingTs = halving.ts;
  const candles = useMemo<Candle[]>(() => days.map(([d, o, h, l, c, v]) => [t0 + d * DAY_MS, o, h, l, c, v]), [t0, days]);
  const [range, setRange] = useState<TaoRange>(TAO_DEFAULT_RANGE);
  const slice = useMemo(() => sliceRange(candles, range), [candles, range]);
  const answer = useMemo(() => taoAnswer(candles, range), [candles, range]);
  const tiles = useMemo(() => taoTiles(candles, range), [candles, range]);
  const layout = useCallback((w: number) => layoutTaoPrice({ candles, range, halving: { ts: halvingTs }, partial }, w), [candles, range, halvingTs, partial]);
  const rows = useMemo(() => taoTableRows(candles, range, partial), [candles, range, partial]);
  const n = slice.length;
  const halvingIn = n > 0 && halvingTs >= slice[0][0] && halvingTs < slice[n - 1][0] + DAY_MS;
  const words = RANGE_WORDS[range];
  const ch24 = live && live.change24h !== null && Number.isFinite(live.change24h) ? live.change24h : null;
  const change = tiles ? direction(tiles.change, 1) : "flat";
  // This month: Now against the open of this UTC month's first daily candle (the month of Now's own read time)
  const opens = useMemo(() => monthOpens(candles), [candles]);
  const open = live ? monthOpenAt(opens, live.asOf) : null;
  const month = live && open ? changeFrom(live.px, open[1]) : null;
  const monthDir = direction(month, 1);
  const seg = <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />;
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
    ...(open
      ? [
          {
            term: "Month open",
            text: (
              <>
                <span className="num">{usdPrice(open[1])}</span>, {utcDate(open[0] * DAY_MS)}, 00:00 UTC candle
              </>
            ),
          },
        ]
      : []),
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
              value: live ? usdPrice(live.px) : null,
              // the price keeps the width of the served one's digits ("$000.00"), so a live price never moves its chip
              room: live && props.mark ? [usdPrice(props.mark.px).replace(/\d/g, "0")] : undefined,
              delta: ch24 !== null ? { text: signedPct(ch24, 2), unit: "24H", room: "+00.00%", dir: direction(ch24, 2) } : undefined,
            },
            { label: words.change, value: tiles ? signedPct(tiles.change, 1) : null, tone: change === "flat" ? undefined : change },
            { label: words.high, value: tiles ? usdPrice(tiles.high) : null },
            { label: "This month", value: month !== null ? signedPct(month, 1) : null, tone: monthDir === "flat" ? undefined : monthDir },
          ]}
        />
        <div className="ctrls tao-ctl-top">{seg}</div>
      </div>
      <div className="tao-wrap">
        <ChartFigure id="tao-f" question={props.title} answer={answer} layout={layout} design="full" className="bt-ts" focusStart="last" />
      </div>
      {/* phones: the range buttons under the chart, so the plot starts sooner (one of the two is shown, by the
          panel's width: charts-bittensor.css) */}
      <div className="ctrls tao-ctl-under">{seg}</div>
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

"use client";

import { useCallback, useMemo } from "react";
import { DAY_MS, TAO_RANGES, sliceRange, type TaoRange } from "@/lib/hub/candles";
import {
  AVG_LABELS,
  AVG_RANGES,
  RANGE_WORDS,
  SOURCE_EARLY,
  TAO_SOURCE,
  averagesNow,
  isEarly,
  layoutTaoPrice,
  recordTile,
  taoAnswer,
  taoAverages,
  taoSource,
  taoSourceLines,
  taoTableCaption,
  taoTableRows,
  taoTiles,
  utcDate,
} from "@/lib/hub/charts/taoPrice";
import { direction, num, signedPct, usdPrice } from "@/lib/hub/format";
import { monthOpenAt, monthOpens, changeFrom } from "@/lib/hub/cycle";
import { liveTaoDays, liveTaoMark, type TaoMark } from "@/lib/hub/live";
import type { Candle } from "@/lib/hub/types";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore, type HowItem } from "./HowTo";
import Legend from "./Legend";
import Seg from "./Seg";
import SourceLine from "./SourceLine";
import StatTiles from "./StatTiles";
import TableView from "./TableView";

/** A day as sent to the browser: [days since the first candle, open, high, low, close, volume in whole TAO]. */
export type TaoDay = [d: number, o: number, h: number, l: number, c: number, v: number];

export type TaoPriceProps = {
  /** The first candle's open time (ms, UTC midnight): Mar 4, 2023, MEXC's first full TAO day, with the seed in front. */
  t0: number;
  /** Every daily candle, oldest first, its time as days after t0 (saves 9 KB of props): MEXC spot's before `h0`, then
   * Hyperliquid's (the server joins them: lib/hub/candles.ts withEarlyCandles). */
  days: TaoDay[];
  /** Hyperliquid's first candle as days after t0, when MEXC's candles are in front of it (absent: all Hyperliquid's). */
  h0?: number;
  /** The last candle is today's and still open. */
  partial: boolean;
  /** When the candles were read (ms): live mids read after it move today's open candle. */
  asOf: number;
  /** The first halving (lib/hub/bittensor.ts FIRST_HALVING): its block and time, drawn when its day is in the range. */
  halving: { ts: number; block: number };
  /** Hyperliquid's TAO mark (hub-marks-v5), the last one read at any age: "Now" and its 24h change (with the mark 24
   * hours ago it is measured from), or null when the server has never had one. The live TAO mid replaces it once
   * newer (lib/hub/live.ts liveTaoMark). */
  mark: TaoMark | null;
  /** The panel's title: the svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
  /** The range shown, and the toggle's setter: the panel's one range, kept across its USD and BTC views (TaoView.tsx). */
  range: TaoRange;
  onRange: (range: TaoRange) => void;
  /** Why the panel's BTC view cannot be shown (BTC's closes missing: the switch's BTC option is disabled), as the last
   * line of How to read this; absent while it can. */
  btcDown?: string;
};

const RANGE_OPTIONS = TAO_RANGES.map((r) => ({ value: r, label: r }));

/**
 * TAO price (BUILD-SPEC 7.5), the USD view of the TAO price panel (its BTC view is TaoBtc.tsx, Dec 16, 2026), dashboard
 * style: five stat tiles (Now with its 24h chip, the range's change in its direction's colour, the range's highest
 * trade, This month: Now against the open of this UTC month's first daily candle, lib/hub/cycle.ts, and From record
 * close: Now against the highest completed daily close, with that close under it, Dec 14, 2026), then the key of the
 * 50D and 200D lines (90D, 1Y and ALL), the source line and the range toggle (30D, 90D, 1Y, ALL, opening on 1Y) in one
 * row (on phones the toggle sits under the chart), then the figure: the same rhythm, ranges and default as TAO vs BTC
 * (Jesus, Dec 15, 2026: "tao price & tao vs btc should be the same"). ALL starts on Mar 4, 2023 with MEXC spot's
 * candles, then Hyperliquid's from Feb 19, 2024. The info and table icons in the header open "How to read this" (data
 * lines) and the table under the plot, both for the selected range. The tiles follow the range (they are rendered here,
 * not by the server section). "Now" reads the marks (a secondary source): the last mark the server has, at any age, in
 * text colour with its 24h chip in its direction's colour (never dimmed or muted for its age; n/a only when there has
 * never been one), then Hyperliquid's live mid every few seconds, which also moves today's open candle (its close, and
 * its high or low when the mid passes them). Never gold.
 */
export default function TaoPrice(props: TaoPriceProps) {
  const { t0, partial, halving } = props;
  // Hyperliquid's first candle (ms) when MEXC's are in front of it
  const h0 = props.h0 !== undefined ? t0 + props.h0 * DAY_MS : null;
  // Now and today's open candle at the live mid, once one is newer than the server's reads
  const hl = useLiveMids();
  const days = useMemo(() => liveTaoDays(props.days, t0, partial, props.asOf, hl), [props.days, t0, partial, props.asOf, hl]);
  const live = useMemo(() => liveTaoMark(props.mark, hl), [props.mark, hl]);
  const halvingTs = halving.ts;
  const candles = useMemo<Candle[]>(() => days.map(([d, o, h, l, c, v]) => [t0 + d * DAY_MS, o, h, l, c, v]), [t0, days]);
  // the averages and the record close are of completed closes only: the server's candles give them (a live tick only
  // moves today's open candle, which neither counts)
  const served = useMemo<Candle[]>(() => props.days.map(([d, o, h, l, c, v]) => [t0 + d * DAY_MS, o, h, l, c, v]), [t0, props.days]);
  const avgs = useMemo(() => taoAverages(served, partial), [served, partial]);
  const { range, onRange } = props;
  const slice = useMemo(() => sliceRange(candles, range), [candles, range]);
  const answer = useMemo(() => taoAnswer(candles, range, h0), [candles, range, h0]);
  const tiles = useMemo(() => taoTiles(candles, range), [candles, range]);
  const layout = useCallback((w: number) => layoutTaoPrice({ candles, range, halving: { ts: halvingTs }, partial, avgs, h0 }, w), [candles, range, halvingTs, partial, avgs, h0]);
  const rows = useMemo(() => taoTableRows(candles, range, partial, avgs), [candles, range, partial, avgs]);
  const lines = AVG_RANGES.includes(range);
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
  // From record close: Now against the highest completed daily close; its room is the served text's (digits as 0s, a
  // minus as the wider plus), so a live tick never widens the value
  const record = useMemo(() => recordTile(served, partial, live ? live.px : null), [served, partial, live]);
  const recordServed = props.mark ? recordTile(served, partial, props.mark.px) : null;
  const recordDir = record ? direction(record.change, 1) : "flat";
  const avgNow = useMemo(() => averagesNow(served, avgs, partial, live ? live.px : null), [served, avgs, partial, live]);
  const seg = <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={onRange} />;
  // How to read this: Days and the price lines (Hyperliquid's, MEXC spot's before it) over every candle, as TAO vs BTC's;
  // Days counts completed days, as TAO vs BTC's does (today's open candle is Range's "last one open")
  const done = candles.length - (partial ? 1 : 0);
  const how: HowItem[] = [
    ...(done > 0
      ? [
          {
            term: "Days",
            text: (
              <>
                <span className="num">{num(done)}</span> since {utcDate(candles[0][0])}
              </>
            ),
          },
        ]
      : []),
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
    ...(record
      ? [
          {
            term: "Record close",
            text: (
              <>
                <span className="num">{usdPrice(record.close)}</span>, {utcDate(record.t)}
                {isEarly(record.t, h0) ? ", MEXC" : ""}: highest UTC daily close since {served.length ? utcDate(served[0][0]) : "listing"}
              </>
            ),
          },
        ]
      : []),
    ...(lines && avgNow && avgNow.d50 !== null
      ? [
          {
            term: AVG_LABELS.d50,
            text: (
              <>
                <span className="num">{usdPrice(avgNow.d50)}</span>, mean of the last 50 completed closes
              </>
            ),
          },
        ]
      : []),
    ...(lines && avgNow
      ? [
          {
            term: AVG_LABELS.d200,
            text: (
              <>
                <span className="num">{usdPrice(avgNow.d200)}</span>, mean of the last 200 completed closes
              </>
            ),
          },
          ...(avgNow.cross ? [{ term: "50D vs 200D", text: `${avgNow.cross.under ? "under" : "over"} since ${utcDate(avgNow.cross.t)}` }] : []),
          ...(avgNow.vs200 !== null ? [{ term: "Now vs 200D", text: <span className="num">{signedPct(avgNow.vs200, 1)}</span> }] : []),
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
    ...taoSourceLines(candles, h0),
    // the BTC view's switch option is disabled: its reason, for screen readers and touch too (its title is a pointer's)
    ...(props.btcDown ? [{ term: "BTC view", text: props.btcDown }] : []),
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
            // the open it is measured from under it, as the Bitcoin sentiment panel's This month (final review fixes, Dec
            // 15, 2026: the open was only in How to read this)
            {
              label: "This month",
              value: month !== null ? signedPct(month, 1) : null,
              tone: monthDir === "flat" ? undefined : monthDir,
              sub: month !== null && open ? `open ${usdPrice(open[1])}` : undefined,
            },
            {
              label: "From record close",
              short: "From record",
              value: record && record.change !== null ? signedPct(record.change, 1) : null,
              room: record && record.change !== null && recordServed && recordServed.change !== null ? [signedPct(recordServed.change, 1).replace(/\d/g, "0").replace(/^-/, "+")] : undefined,
              tone: recordDir === "flat" ? undefined : recordDir,
              // the basis under the value at every width ("close", as This month's "open"): on phones the label is "From
              // record", beside the range's high, a wick (Dec 14, 2026 B2 review). The date never splits: a narrow tile
              // breaks after the close ("close $731.62," over "Mar 7, 2024")
              sub: record ? `close ${usdPrice(record.close)}, ${utcDate(record.t).replace(/ /g, "\u00a0")}` : undefined,
            },
          ]}
        />
      </div>
      {/* one row, as TAO vs BTC's: the key of the average lines, the source line (TAO DCA's words and place: "MEXC spot,
          then Hyperliquid perp" when the range starts on MEXC's candles) and, from a 600 px panel, the range toggle at
          its right. The row keeps its size at every range: on 30D, where no average is drawn, the key keeps its place
          unseen (data-avg, charts-bittensor.css), and the source line is as wide as its longer words */}
      <div className="c-bar tao-bar" data-avg={lines ? undefined : "off"}>
        <Legend
          label="Key"
          items={[
            { label: AVG_LABELS.d50, key: "tick", shape: "line" },
            { label: AVG_LABELS.d200, key: "ref", shape: "line" },
          ]}
        />
        <div className="tao-end">
          <SourceLine text={taoSource(slice, h0)} words={[SOURCE_EARLY, TAO_SOURCE]} />
          <div className="ctrls tao-ctl-top">{seg}</div>
        </div>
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
            caption={taoTableCaption(candles, range, lines, h0)}
            columns={[
              { label: "Day (UTC)" },
              { label: "Open", numeric: true },
              { label: "High", numeric: true },
              { label: "Low", numeric: true },
              { label: "Close", numeric: true },
              ...(lines ? [{ label: AVG_LABELS.d50, numeric: true }, { label: AVG_LABELS.d200, numeric: true }] : []),
              { label: "Volume TAO", numeric: true },
            ]}
            rows={rows}
          />
        }
      />
    </>
  );
}

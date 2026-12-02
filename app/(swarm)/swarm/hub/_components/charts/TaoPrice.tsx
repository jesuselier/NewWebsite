"use client";

import { useCallback, useMemo, useState } from "react";
import { DAY_MS, TAO_DEFAULT_RANGE, TAO_RANGES, candleMode, sliceRange, type TaoRange } from "@/lib/hub/candles";
import { RANGE_WORDS, TAO_PHONE_W, layoutTaoPrice, taoAnswer, taoRange, taoTableRows, utcDate } from "@/lib/hub/charts/taoPrice";
import { num, usdPrice } from "@/lib/hub/format";
import type { Candle } from "@/lib/hub/types";
import ChartFigure from "./ChartFigure";
import Seg from "./Seg";
import { AnswerText, SubnetChange } from "./SubnetText";
import TableView from "./TableView";
import { useChartWidth } from "./useChartWidth";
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
  question: string;
};

const RANGE_OPTIONS = TAO_RANGES.map((r) => ({ value: r, label: r }));
/** The plot's side margins in layoutTaoPrice (left 4, right axis 64): a day's slot is (width - 68) / days. */
const SIDE = 68;

/**
 * TAO price (BUILD-SPEC 7.5): the answer line, the stat row (Now is the ONE gold number of the Bittensor view, mono),
 * the range toggle, a legend that names what is drawn at this width, the figure and the table view, all for the
 * selected range. "Now" reads the marks (a secondary source): muted while stale, "n/a" once too old; the candles still
 * draw.
 */
export default function TaoPrice(props: TaoPriceProps) {
  const { t0, days, partial, halving } = props;
  const halvingTs = halving.ts;
  const candles = useMemo<Candle[]>(() => days.map(([d, o, h, l, c, v]) => [t0 + d * DAY_MS, o, h, l, c, v]), [t0, days]);
  const [range, setRange] = useState<TaoRange>(TAO_DEFAULT_RANGE);
  const [wrap, width] = useChartWidth<HTMLDivElement>();
  const markState = useSourceState("marks", props.mark ? props.mark.asOf : null, props.renderedAt);
  const slice = useMemo(() => sliceRange(candles, range), [candles, range]);
  const r = useMemo(() => taoRange(candles, range), [candles, range]);
  const answer = useMemo(() => taoAnswer(candles, range), [candles, range]);
  const layout = useCallback((w: number) => layoutTaoPrice({ candles, range, halving: { ts: halvingTs }, partial }, w), [candles, range, halvingTs, partial]);
  const rows = useMemo(() => taoTableRows(candles, range, partial), [candles, range, partial]);
  const n = slice.length;
  const halvingIn = n > 0 && halvingTs >= slice[0][0] && halvingTs < slice[n - 1][0] + DAY_MS;
  // What the figure draws: candles where a body is 7 px or wider (never on phones), else the close line. Before the
  // width is measured (server, no JavaScript) the legend follows the server variants by container query (charts-bittensor.css).
  const candlesAt = (w: number) => n > 0 && w >= TAO_PHONE_W && candleMode((Math.round(w) - SIDE) / n).mode === "candles";
  const mode = width === null ? (candlesAt(1000) ? "css" : "line") : candlesAt(width) ? "candles" : "line";
  const words = RANGE_WORDS[range];
  const live = props.mark && (markState === "fresh" || markState === "stale") ? props.mark : null;
  const perp = "Hyperliquid's TAO perpetual is a futures contract with no expiry that tracks TAO. ";
  // The jargon line says what is drawn: candles or the close line (before the width is measured, both, one shown by
  // the same container query as the legend).
  const explain = (
    <>
      {perp}
      {mode !== "line" ? (
        <span className="tao-x-c">Each candle is one UTC day: the box spans the open and the close, the thin line the highest and lowest trade.</span>
      ) : null}
      {mode !== "candles" ? (
        <span className="tao-x-l">The line is each UTC day&apos;s closing price; the two dots mark the highest and lowest single trade, which sit above or below it.</span>
      ) : null}
    </>
  );
  return (
    <>
      <p className={`c-a tao-${mode}`}>
        <AnswerText text={answer} explain={explain} />
      </p>
      <div className="c-bar tao-bar">
        <div className="stats">
          <div className="stat">
            <span className="k">Now</span>
            {live ? (
              <span className={`v big${markState === "fresh" ? " gold" : " tao-na"}`}>{usdPrice(live.px)}</span>
            ) : (
              <span className="v big tao-na">n/a</span>
            )}
            <span className="d">
              {live ? <SubnetChange value={live.change24h} decimals={2} /> : null}
              <span className="mut">{live ? " 24h, Hyperliquid mark" : " Hyperliquid mark unavailable"}</span>
            </span>
          </div>
          <div className="stat">
            <span className="k">{words.label} change</span>
            <span className="v">{r ? <SubnetChange value={r.stats.change} /> : "n/a"}</span>
          </div>
          <div className="stat">
            <span className="k">{words.label} highest trade</span>
            <span className="v">{r ? usdPrice(r.stats.high) : "n/a"}</span>
          </div>
          <div className="stat">
            <span className="k">{words.label} lowest trade</span>
            <span className="v">{r ? usdPrice(r.stats.low) : "n/a"}</span>
          </div>
        </div>
        <div className="ctrls">
          <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
        </div>
      </div>
      <div ref={wrap} className="tao-wrap">
        <ul className={`legend tao-legend tao-${mode}`} aria-label="Legend">
          {mode !== "line" ? (
            <>
              <li className="tao-lg-c">
                <span className="lk lk-rect bt-hollow k-up" aria-hidden="true" />
                <span>Up day, closed higher</span>
              </li>
              <li className="tao-lg-c">
                <span className="lk lk-rect k-down" aria-hidden="true" />
                <span>Down day</span>
              </li>
            </>
          ) : null}
          {mode !== "candles" ? (
            <>
              <li className="tao-lg-l">
                <span className="lk lk-line k-price" aria-hidden="true" />
                <span>Daily close</span>
              </li>
              <li className="tao-lg-l">
                <span className="lk lk-dot k-price" aria-hidden="true" />
                <span>Highest and lowest trade</span>
              </li>
            </>
          ) : null}
          {halvingIn ? (
            <li>
              <span className="lk lk-line k-ref" aria-hidden="true" />
              <span>First halving: new TAO a day cut in half</span>
            </li>
          ) : null}
          <li>
            <span className="lk lk-rect k-other" aria-hidden="true" />
            <span>Volume, TAO traded a day</span>
          </li>
        </ul>
        <ChartFigure id="tao-f" question={props.question} answer={answer} layout={layout} design="full" className="bt-ts" focusStart="last" />
      </div>
      <TableView
        caption={`TAO daily prices in US dollars and volume in TAO, ${words.table}, newest first`}
        columns={[{ label: "Day (UTC)" }, { label: "Open", numeric: true }, { label: "High", numeric: true }, { label: "Low", numeric: true }, { label: "Close", numeric: true }, { label: "Volume TAO", numeric: true }]}
        rows={rows}
      />
      <p className="c-foot">
        Daily candles from Hyperliquid&apos;s TAO perpetual, UTC days: <span className="num">{num(candles.length)}</span> days since it listed on{" "}
        {candles.length ? utcDate(candles[0][0]) : "n/a"}. On phones and long ranges the chart shows each day&apos;s close as a line.
        {halvingIn ? (
          <>
            {" "}
            The marked line is the first halving, block <span className="num">{num(halving.block)}</span> ({utcDate(halving.ts)}): TAO issued passed 10.5
            million and the new TAO paid out each day was cut in half.
          </>
        ) : null}{" "}
        Now is Hyperliquid&apos;s mark price{partial ? "; the chart's last day is still open" : ""}.
      </p>
    </>
  );
}

"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  SENTIMENT_DEFAULT_RANGE,
  SENTIMENT_RANGES,
  emptySentiment,
  layoutSentiment,
  rangeWords,
  sentimentAnswer,
  sentimentTableRows,
  sliceDays,
  type SentimentRange,
} from "@/lib/hub/charts/sentiment";
import { DAY_MS } from "@/lib/hub/candles";
import { dayDate } from "@/lib/hub/charts/sentiment";
import { BTC_HALVING, cycleNumbers, type DayClose, type MonthOpen, type PriceAt } from "@/lib/hub/cycle";
import { FNG_CLASSES, FNG_CLASSES_SHORT, FNG_PAGE, unpackDays, type FngDay, type FngTiles, type SentimentPack } from "@/lib/hub/fng";
import { direction, num, signedPct, usdPrice, utcDay } from "@/lib/hub/format";
import { liveBtcDays, livePrice } from "@/lib/hub/live";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore, type HowItem } from "./HowTo";
import { TableIcon } from "./Icons";
import MacroTable from "./MacroTable";
import Seg from "./Seg";
import StatTiles, { TileUnit, type StatTone } from "./StatTiles";

export type SentimentChartProps = {
  /** Every day with both a BTC close and a reading, oldest first, packed (lib/hub/fng.ts packDays). */
  pack: SentimentPack;
  /** The last day's close is today's, still open. */
  partial: boolean;
  /** When the BTC closes were read (ms): while today's close is open, Hyperliquid's live BTC mid read after it is the
   * last dot's price (lib/hub/live.ts liveBtcDays). */
  btcAsOf: number;
  /** false: Hyperliquid's BTC closes are missing, so the plot is an empty frame (the tiles still show). */
  btc: boolean;
  /** Now, yesterday, last week and last month (by date, from every reading). */
  tiles: FngTiles;
  /** The panel's title: the svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
  /**
   * The BTC cycle tiles' inputs (lib/hub/cycle.ts): the server's BTC price and its read time (Hyperliquid's mid from
   * the marks read; the live mid replaces it once newer), the record close over closed days, and the last months'
   * opens. `now` null: no BTC price yet (the change tiles read n/a until a live mid comes).
   */
  cycle: { now: PriceAt | null; record: DayClose | null; opens: MonthOpen[] };
  /** The page's render time (ms): the day count and the macro countdown before the browser's clock takes over. */
  renderedAt: number;
};

const RANGE_OPTIONS = SENTIMENT_RANGES.map((r) => ({ value: r, label: r }));
/** Table rows shown before "Show all". */
const TABLE_FIRST = 30;
const COLUMNS = [
  { label: "Day (UTC)", numeric: false },
  { label: "BTC close", numeric: true },
  { label: "Reading", numeric: true },
  { label: "Class", numeric: false },
];

/**
 * The Now tile's value: the latest reading in its class's colour and its class as a chip (a dot in the class's colour,
 * the word in text colour; a shorter word on phones, the full one for screen readers).
 */
function reading(d: FngDay | null): ReactNode {
  if (!d) return null;
  return (
    <>
      <span className={`snt-now snt-k${d[2]}`}>{d[1]}</span>
      <span className={`snt-cls snt-k${d[2]}`}>
        <span className="snt-wl">{FNG_CLASSES[d[2]]}</span>
        <span className="snt-ws" aria-hidden="true">
          {FNG_CLASSES_SHORT[d[2]]}
        </span>
      </span>
    </>
  );
}

/** An earlier reading in the split tile: a dot in its class's colour and the value (the class in words for screen
 * readers and in the hover title). */
function prior(d: FngDay | null): ReactNode {
  if (!d) return null;
  return (
    <span className="snt-pv" title={`${dayDate(d[0])}: ${d[1]}, ${FNG_CLASSES[d[2]]}`}>
      <span className={`snt-pd snt-k${d[2]}`} aria-hidden="true" />
      {d[1]}
      <span className="sr-only"> {FNG_CLASSES[d[2]]};</span>
    </span>
  );
}

/** A change's colour: teal up, coral down, none when it rounds to 0.0%. */
function toneOf(x: number): StatTone | undefined {
  const d = direction(x, 1);
  return d === "flat" ? undefined : d;
}

/**
 * The table view: the chart's days newest first, 30 rows, then every row of the range on "Show all" (a real button with
 * aria-expanded). Without JavaScript the first 30 rows show. Same markup and classes as TableView (its icon sits in the
 * panel header). Text cells only.
 */
function SentimentTable({ caption, rows }: { caption: string; rows: string[][] }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, TABLE_FIRST);
  return (
    <details className="tv">
      <summary className="p-tool" aria-label="Show as table" title="Show as table">
        <TableIcon />
      </summary>
      <div className="tv-wrap" role="region" aria-label={caption} tabIndex={0}>
        <table>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c.label} scope="col" className={c.numeric ? "n" : undefined}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody id="snt-rows">
            {shown.map((r) => (
              <tr key={r[0]}>
                <th scope="row">{r[0]}</th>
                <td className="n">{r[1]}</td>
                <td className="n">{r[2]}</td>
                <td>{r[3]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > TABLE_FIRST ? (
        <button type="button" className="btn-out snt-all" aria-expanded={all} aria-controls="snt-rows" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${num(rows.length)}`}
        </button>
      ) : null}
    </details>
  );
}

/**
 * Bitcoin sentiment, dashboard style. Five stat tiles: Now (the latest reading, its class and its day), the readings
 * 1 day, 1 week and 1 month before it in one split tile, then the three BTC cycle numbers (Since halving, From record
 * close, This month; lib/hub/cycle.ts) at Hyperliquid's BTC mid, live once a newer mid comes. Then the five class keys
 * with the unit and the range toggle on their row, the figure (BTC's daily close, a dot a day in the day's class
 * colour), and the macro calendar (MacroTable) right under it, never above. The info and table icons in the header
 * open "How to read this" and the table under the plot, the table for the selected range. Never gold.
 */
export default function SentimentChart(props: SentimentChartProps) {
  const { pack, partial, btc, tiles, title, btcAsOf, cycle, renderedAt } = props;
  const hl = useLiveMids();
  // BTC now: the live mid once it is newer than the server's price; the three numbers all at that price's time
  const btcNow = useMemo(() => livePrice("BTC", cycle.now, hl), [cycle.now, hl]);
  const cyc = useMemo(() => cycleNumbers(btcNow, cycle.record, cycle.opens, renderedAt), [btcNow, cycle.record, cycle.opens, renderedAt]);
  const served = useMemo(() => unpackDays(pack), [pack]);
  const days = useMemo(() => liveBtcDays(served, partial, btcAsOf, hl), [served, partial, btcAsOf, hl]);
  const [range, setRange] = useState<SentimentRange>(SENTIMENT_DEFAULT_RANGE);
  const slice = useMemo(() => sliceDays(days, range), [days, range]);
  const answer = useMemo(() => (btc ? sentimentAnswer(days, range) : "No BTC prices."), [btc, days, range]);
  const layout = useCallback((w: number) => (btc ? layoutSentiment({ days, range, partial }, w) : emptySentiment(w, "BTC price unavailable")), [btc, days, range, partial]);
  const rows = useMemo(() => sentimentTableRows(days, range, partial), [days, range, partial]);
  const words = rangeWords(range, slice.length ? slice[0][0] : 0);
  const how: HowItem[] = [
    {
      term: "Index",
      text: (
        <>
          <a href={FNG_PAGE} target="_blank" rel="noopener">
            alternative.me
            <span className="sr-only"> (opens in a new tab)</span>
          </a>{" "}
          Crypto Fear &amp; Greed Index, 0 to 100, updated daily
        </>
      ),
    },
    { term: "Dot", text: "One UTC day: BTC's daily close, in that day's class colour" },
    { term: "Sources", text: "alternative.me; BTC perp daily closes from Hyperliquid" },
    { term: "BTC price", text: "traded days only, from Feb 26, 2023; today's dot at the live mid" },
    {
      term: "Halving",
      text: (
        <>
          block <span className="num">{num(BTC_HALVING.block)}</span>, {dayDate(BTC_HALVING.day)}, day 0
        </>
      ),
    },
    ...(cyc.record
      ? [
          {
            term: "Record close",
            text: (
              <>
                <span className="num">{usdPrice(cyc.record.close[1])}</span>, {dayDate(cyc.record.close[0])}: highest UTC daily close on Hyperliquid
              </>
            ),
          },
        ]
      : []),
    ...(cyc.month
      ? [
          {
            term: "Month open",
            text: (
              <>
                <span className="num">{usdPrice(cyc.month.open[1])}</span>, {dayDate(cyc.month.open[0])}, 00:00 UTC candle
              </>
            ),
          },
        ]
      : []),
    { term: "Macro", text: "Fed and BLS schedules, Eastern times in UTC" },
  ];
  const rec = cyc.record;
  const mon = cyc.month;
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            { label: "Now", aside: tiles.now ? utcDay(tiles.now[0] * DAY_MS) : undefined, value: reading(tiles.now) },
            {
              label: "Earlier readings",
              value: null,
              cols: [
                { key: "1D ago", short: "1D", value: prior(tiles.yesterday) },
                { key: "1W ago", short: "1W", value: prior(tiles.week) },
                { key: "1M ago", short: "1M", value: prior(tiles.month) },
              ],
            },
            {
              label: "Since halving",
              short: "Halving",
              value: (
                <>
                  {num(cyc.sinceHalving)} <TileUnit>days</TileUnit>
                </>
              ),
              sub: dayDate(BTC_HALVING.day),
            },
            {
              label: "From record close",
              short: "From record",
              value: rec ? signedPct(rec.change, 1) : null,
              tone: rec ? toneOf(rec.change) : undefined,
              sub: rec ? `${usdPrice(rec.close[1])}, ${dayDate(rec.close[0])}` : undefined,
            },
            {
              label: "This month",
              value: mon ? signedPct(mon.change, 1) : null,
              tone: mon ? toneOf(mon.change) : undefined,
              sub: mon ? `open ${usdPrice(mon.open[1])}` : undefined,
            },
          ]}
        />
      </div>
      <div className="c-bar">
        <ul className="legend snt-legend" aria-label="Fear and Greed classes">
          {FNG_CLASSES.map((name, k) => (
            <li key={name}>
              <span className={`lk lk-dot snt-k${k}`} aria-hidden="true" />
              <span className="snt-wl">{name}</span>
              <span className="snt-ws" aria-hidden="true">
                {FNG_CLASSES_SHORT[k]}
              </span>
            </li>
          ))}
        </ul>
        {btc ? (
          <div className="snt-capbar">
            <p className="c-unit snt-cap">BTC price, USD</p>
            <div className="ctrls">
              <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
            </div>
          </div>
        ) : null}
      </div>
      <ChartFigure id="snt-f" question={title} answer={answer} layout={layout} design="full" className="snt-ts" focusStart="last" />
      <MacroTable renderedAt={renderedAt} />
      <ChartMore
        how={<HowTo items={how} />}
        table={
          btc && rows.length ? <SentimentTable caption={`Bitcoin daily close in US dollars, Fear and Greed reading and class, ${words.table}, newest first`} rows={rows} /> : undefined
        }
      />
    </>
  );
}

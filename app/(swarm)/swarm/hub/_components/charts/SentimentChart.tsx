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
import { FNG_CLASSES, FNG_PAGE, unpackDays, type FngDay, type FngTiles, type SentimentPack } from "@/lib/hub/fng";
import { num } from "@/lib/hub/format";
import { liveBtcDays } from "@/lib/hub/live";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore, type HowItem } from "./HowTo";
import { TableIcon } from "./Icons";
import Seg from "./Seg";
import StatTiles from "./StatTiles";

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
 * A tile's value: the reading and its class as a chip (a dot in the class's colour, the word in text colour). The
 * latest reading (`now`) also wears its class colour.
 */
function reading(d: FngDay | null, now = false): ReactNode {
  if (!d) return null;
  return (
    <>
      {now ? <span className={`snt-now snt-k${d[2]}`}>{d[1]}</span> : d[1]}
      <span className={`snt-cls snt-k${d[2]}`}>{FNG_CLASSES[d[2]]}</span>
    </>
  );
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
 * Bitcoin sentiment, dashboard style: four stat tiles (Now, Yesterday, Last week, Last month: the reading and its
 * class) with the range toggle on their row, the five class keys, then the figure (BTC's daily close, a dot a day in
 * the day's class colour), nothing under it. The info and table icons in the header open "How to read this" and the
 * table under the plot, the table for the selected range. Never gold.
 */
export default function SentimentChart(props: SentimentChartProps) {
  const { pack, partial, btc, tiles, title, btcAsOf } = props;
  const hl = useLiveMids();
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
  ];
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            { label: "Now", value: reading(tiles.now, true) },
            { label: "Yesterday", value: reading(tiles.yesterday) },
            { label: "Last week", value: reading(tiles.week) },
            { label: "Last month", value: reading(tiles.month) },
          ]}
        />
        {btc ? (
          <div className="ctrls">
            <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />
          </div>
        ) : null}
      </div>
      <div className="c-bar">
        <ul className="legend snt-legend" aria-label="Fear and Greed classes">
          {FNG_CLASSES.map((name, k) => (
            <li key={name}>
              <span className={`lk lk-dot snt-k${k}`} aria-hidden="true" />
              <span>{name}</span>
            </li>
          ))}
        </ul>
        {btc ? <p className="c-unit snt-cap">BTC price, USD</p> : null}
      </div>
      <ChartFigure id="snt-f" question={title} answer={answer} layout={layout} design="full" className="snt-ts" focusStart="last" />
      <ChartMore
        how={<HowTo items={how} />}
        table={
          btc && rows.length ? <SentimentTable caption={`Bitcoin daily close in US dollars, Fear and Greed reading and class, ${words.table}, newest first`} rows={rows} /> : undefined
        }
      />
    </>
  );
}

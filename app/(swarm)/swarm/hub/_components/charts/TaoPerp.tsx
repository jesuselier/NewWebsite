"use client";

import { useCallback, useMemo, useState } from "react";
import {
  FUNDING_DEFAULT,
  FUNDING_DOWN,
  FUNDING_KEYS,
  FUNDING_RANGES,
  FUNDING_UNIT,
  fundingAnswer,
  fundingPoints,
  fundingTable,
  layoutFunding,
  type FundingRange,
  type FundingSeries,
  type PerpTile,
} from "@/lib/hub/charts/funding";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import Seg from "./Seg";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";

export type TaoPerpProps = {
  /** The five tiles as text, computed on the server (lib/hub/charts/funding.ts perpTiles). */
  tiles: PerpTile[];
  /** How to read this, label and number lines (perpHow). */
  how: { term: string; text: string }[];
  /** The last 168 hourly rates and 90 daily means (fundingSeries), or null without the funding history. */
  series: FundingSeries | null;
  /** true when the funding history read failed: its Unavailable line in place of the key and the chart. */
  down?: boolean;
  /** The chart's name: the svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
};

const RANGE_OPTIONS = FUNDING_RANGES.map((r) => ({ value: r, label: r }));

/**
 * TAO perp (Dec 14, 2026), dashboard style: five stat tiles (Funding now, Funding 7D avg, Open interest, Volume 24h,
 * Whales net; the funding values carry "a year"), then the unit and the key, with the source (Hyperliquid) and the
 * range toggle at the right of their row (on phones the toggle sits under the chart), then the figure: TAO's funding as % a year, columns up when longs pay and down
 * when shorts pay (the keys draw the same: a column above or below a line), the resting rate as a thin line; 7D
 * hourly, 30D and 90D one column a UTC day. The tiles are the server's text and never move between refreshes. Never gold.
 */
export default function TaoPerp(props: TaoPerpProps) {
  const [range, setRange] = useState<FundingRange>(FUNDING_DEFAULT);
  const points = useMemo(() => (props.series ? fundingPoints(props.series, range) : []), [props.series, range]);
  const layout = useCallback((w: number) => layoutFunding(points, w), [points]);
  const answer = useMemo(() => fundingAnswer(points, range), [points, range]);
  const table = useMemo(() => fundingTable(points, range), [points, range]);
  const seg = <Seg label="Time range" options={RANGE_OPTIONS} value={range} onChange={setRange} />;
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={props.tiles.map((t) => ({
            label: t.label,
            short: t.short,
            value:
              t.value !== null && t.unit ? (
                <>
                  {t.value} <TileUnit>{t.unit}</TileUnit>
                </>
              ) : (
                t.value
              ),
            sub: t.sub,
            tone: t.tone,
          }))}
        />
      </div>
      {/* the funding history did not answer (final review fixes, Dec 15, 2026): one Unavailable line where the key and
          the chart go, never an empty plot under a key or "No TAO funding", which reads as a zero rate */}
      {props.down ? (
        <p className="tp-msg">{FUNDING_DOWN}</p>
      ) : (
        <>
          {/* the unit and the key, then the source and, from a 600 px panel, the range toggle at the right of the same
              row; on phones the unit and the source share the first line and the key takes the second
              (charts-bittensor.css) */}
          <div className="c-bar tp-bar">
            <p className="c-unit tp-unit">{FUNDING_UNIT}</p>
            <Legend
              label="Key"
              items={[
                { label: FUNDING_KEYS.longs, key: "long", shape: "rect" },
                { label: FUNDING_KEYS.shorts, key: "short", shape: "rect" },
                { label: FUNDING_KEYS.rest, key: "ref", shape: "line" },
              ]}
            />
            <p className="c-src tp-src">Hyperliquid</p>
            {props.series ? <div className="ctrls tp-ctl-top">{seg}</div> : null}
          </div>
          <ChartFigure id="tp-f" question={props.title} answer={answer} layout={layout} design="full" focusStart="last" />
        </>
      )}
      {/* phones: the range buttons under the chart, so the plot starts sooner (one of the two shows, by the panel's
          width: charts-bittensor.css) */}
      {props.series ? <div className="ctrls tp-ctl-under">{seg}</div> : null}
      <ChartMore
        how={<HowTo items={props.how} />}
        table={points.length ? <TableView caption={table.caption} columns={table.columns} rows={table.rows} /> : undefined}
      />
    </>
  );
}

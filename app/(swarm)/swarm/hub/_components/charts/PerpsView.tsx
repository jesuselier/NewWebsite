"use client";

import { useCallback, useMemo } from "react";
import {
  PERPS_KEYS,
  PERPS_UNIT,
  YEAR_UNIT,
  layoutPerps,
  perpsAnswer,
  perpsHow,
  perpsSummary,
  perpsTable,
  yearPct,
  yearly,
  type PerpRow,
} from "@/lib/hub/charts/perps";
import { compactUsd, direction, num } from "@/lib/hub/format";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import StatTiles, { TileUnit, type StatTone } from "./StatTiles";
import TableView from "./TableView";

export type PerpsViewProps = {
  /** Every listed perp of the marks read with its funding rate, largest open interest first (charts/perps.ts perpRows). */
  rows: PerpRow[];
  /** When the marks were read (ms): the funding rates are the hour's at that time. */
  asOf: number;
  /** The svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
};

/** A funding rate's colour: teal when longs pay, coral when shorts pay, none when it rounds to 0.00%. */
function tone(x: number | null): StatTone | undefined {
  if (x === null) return undefined;
  const d = direction(x, 2);
  return d === "up" ? "long" : d === "down" ? "short" : undefined;
}

/** A rate a year with its unit, or null (the tile's n/a). */
function year(rate: number | null) {
  return rate === null ? null : (
    <>
      {yearPct(yearly(rate))} <TileUnit>{YEAR_UNIT}</TileUnit>
    </>
  );
}

/**
 * Perps (Dec 15, 2026), the Fear & Greed panel's second view, dashboard style: five tiles (open interest and 24 hour
 * volume over every listed perp but TAO's, the funding rate weighted by open interest, BTC's funding with ETH's under it, how
 * many perps' shorts pay), then the keys and the unit, then the figure: the funding rate a year of the largest perps
 * by open interest, a bar each. Everything is the minute's marks read (Hyperliquid's main market), so nothing here
 * moves between refreshes. Never gold.
 */
export default function PerpsView({ rows, asOf, title }: PerpsViewProps) {
  const s = useMemo(() => perpsSummary(rows), [rows]);
  const layout = useCallback((w: number) => layoutPerps(rows, w), [rows]);
  const answer = useMemo(() => perpsAnswer(rows, s), [rows, s]);
  const table = useMemo(() => perpsTable(rows, asOf), [rows, asOf]);
  const how = [...perpsHow(s, asOf), { term: "Macro", text: "Fed and BLS schedules, Eastern times in UTC" }];
  const ratio = s.oi > 0 ? s.vol / s.oi : null;
  return (
    <>
      <div className="c-top">
        <StatTiles
          items={[
            { label: "Open interest", value: s.nOi ? compactUsd(s.oi) : null, sub: s.nOi ? `${num(s.nOi)} perps` : undefined },
            { label: "Volume 24H", value: s.nVol ? compactUsd(s.vol) : null, sub: ratio !== null ? `${num(ratio, 2)}x open interest` : undefined },
            { label: "Avg funding", value: year(s.weighted), tone: tone(s.weighted), sub: s.weighted !== null ? "weighted by open interest" : undefined },
            { label: "BTC funding", value: year(s.btc), tone: tone(s.btc), sub: s.eth !== null ? `ETH ${yearPct(yearly(s.eth))}` : undefined },
            {
              label: "Shorts paying",
              short: "Shorts pay",
              value: s.nRate ? (
                <>
                  {num(s.negative)} <TileUnit>of {num(s.nRate)}</TileUnit>
                </>
              ) : null,
              sub: s.nRate ? "perps, negative funding" : undefined,
            },
          ]}
        />
      </div>
      <div className="c-bar">
        <Legend
          label="Key"
          items={[
            { label: PERPS_KEYS.longs, key: "long", shape: "rect" },
            { label: PERPS_KEYS.shorts, key: "short", shape: "rect" },
            { label: PERPS_KEYS.rest, key: "ref", shape: "line" },
          ]}
        />
        <p className="c-unit snt-cap">{PERPS_UNIT}</p>
      </div>
      <ChartFigure id="snt-pf" question={title} answer={answer} layout={layout} design="full" className="snt-pr" focusStart="first" />
      <ChartMore
        how={<HowTo items={how} />}
        table={<TableView caption={table.caption} columns={table.columns} rows={table.rows} />}
      />
    </>
  );
}


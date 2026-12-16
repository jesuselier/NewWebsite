"use client";

import { useCallback, useMemo } from "react";
import {
  PERPS_KEYS,
  PERPS_UNIT,
  YEAR_UNIT,
  fundingTone,
  layoutPerps,
  perpsAnswer,
  perpsHow,
  perpsSummary,
  perpsTable,
  yearPct,
  yearly,
  type PerpRow,
} from "@/lib/hub/charts/perps";
import { compactUsd, num } from "@/lib/hub/format";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";

export type PerpsViewProps = {
  /** Every listed perp of the marks read with its funding rate, largest open interest first (charts/perps.ts perpRows). */
  rows: PerpRow[];
  /** When the marks were read (ms): the funding rates are the hour's at that time. */
  asOf: number;
  /** The svg's <title> (its summary sentence is the <desc>, never shown). */
  title: string;
};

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
 * by open interest, a bar each. Everything is the marks read (Hyperliquid's main market, every 10 minutes), so nothing
 * here moves between refreshes. Never gold.
 */
export default function PerpsView({ rows, asOf, title }: PerpsViewProps) {
  const s = useMemo(() => perpsSummary(rows), [rows]);
  const layout = useCallback((w: number) => layoutPerps(rows, w), [rows]);
  // the summary of the rows drawn at each width (10 on a phone, 12 wider), as the layout draws them
  const answer = useCallback((w: number) => perpsAnswer(rows, s, w), [rows, s]);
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
            { label: "Avg funding", value: year(s.weighted), tone: fundingTone(s.weighted), sub: s.weighted !== null ? "weighted by open interest" : undefined },
            { label: "BTC funding", value: year(s.btc), tone: fundingTone(s.btc), sub: s.eth !== null ? `ETH ${yearPct(yearly(s.eth))}` : undefined },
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

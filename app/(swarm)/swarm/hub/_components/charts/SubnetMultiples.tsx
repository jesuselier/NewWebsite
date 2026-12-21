"use client";

import { useCallback, useMemo, useState } from "react";
import type { SubnetSeries } from "@/lib/hub/btHistory";
import { layoutMultiple, relative, sharedScale, type MultiplesScale } from "@/lib/hub/charts/multiples";
import { utcDay } from "@/lib/hub/format";
import ChartFigure from "./ChartFigure";
import { SubnetChange } from "./SubnetText";
import { useChartWidth } from "./useChartWidth";

export type SubnetMultiplesProps = {
  /** The shared frame: one time (ms) per reading, oldest first (archive samples, then the live snapshot if newer). */
  t: number[];
  /** The ten largest subnets by market cap, prices on the frame (null: no reading). */
  series: SubnetSeries[];
  /** The panel's title and a one-sentence summary: the grid's accessible name (never shown). */
  title: string;
  summary: string;
};

/**
 * The cell plot widths the server lays out (ChartFigure `design`), one per panel body range, and the grid's columns
 * there (charts-bittensor.css): 5 columns from an 880 px body (1,440 px screens: a 182 px plot), 2 from 600 px (334 px
 * at the 760 design), 2 on phones (140 px). Ten panels as 5 x 2 or 2 x 5, never with an orphan in a last row.
 */
const CELL_DESIGN = [182, 334, 140] as const;
const CELL_COLS = [5, 2, 2] as const;

/**
 * The grid's columns at its measured width, by the stylesheet's own rule (charts-bittensor.css .sm: 5 columns, 2 under
 * `@container (max-width: 879px)` on the panel body, the size container): the body is the grid plus the figure's side
 * padding (hub.css .c-body, 20 px a side; 16 px under a 641 px window, where the body is far under 880 px anyway).
 * Worked out from the width the chart already measures, never read back from the page: reading the grid's computed
 * columns after the exact-width charts swapped in was a forced layout of the whole page, 188 ms at 4x CPU inside the
 * hydration task (Dec 20, 2026, speed audit). The width is whole pixels (clientWidth), so a body less than half a
 * pixel over 879 px can read 2 columns where the grid shows 5: only which cells draw the axis labels differs.
 * tests/hub-runtime.test.mjs pins these numbers to the stylesheets.
 */
export const SM_FIVE_FROM = 880;
export const SM_BODY_SIDES = 40;
export function smCols(gridW: number): 5 | 2 {
  return gridW + SM_BODY_SIDES >= SM_FIVE_FROM ? 5 : 2;
}

/**
 * Largest subnets, 30 days (BUILD-SPEC 7.6): ten small multiples on one shared % scale, a synced crosshair (hovering
 * or stepping through one panel moves every panel to that reading, and every header shows that day's change and
 * price), gridline labels in the first column only. Each panel is its own tab stop (arrows step the days).
 */
export default function SubnetMultiples({ t, series, title, summary }: SubnetMultiplesProps) {
  const scale = useMemo(() => sharedScale(series, t), [series, t]);
  const [grid, gridW] = useChartWidth<HTMLDivElement>();
  // the server's variants follow their design widths (CELL_COLS); the exact-width cells, the grid's columns at its width
  const cols = gridW === null ? null : smCols(gridW);
  const [active, setActive] = useState<number | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  // the tooltip card only where there is room for it beside the plot; phones read the headers
  const tips = gridW === null || gridW >= 560;
  return (
    <div ref={grid} className="sm" role="group" aria-label={`${title}. ${summary}`}>
      {series.map((s, k) => (
        <SubnetCell
          key={s.netuid}
          s={s}
          k={k}
          n={series.length}
          t={t}
          scale={scale}
          cols={cols}
          active={active}
          tip={tips && from === k}
          onActive={(i) => {
            setActive(i);
            setFrom(i === null ? null : k);
          }}
        />
      ))}
    </div>
  );
}

function SubnetCell(props: {
  s: SubnetSeries;
  k: number;
  /** How many panels (the last row draws the dates). */
  n: number;
  t: number[];
  scale: MultiplesScale;
  cols: number | null;
  active: number | null;
  tip: boolean;
  onActive: (i: number | null) => void;
}) {
  const { s, k, n, t, scale, cols, active } = props;
  const layout = useCallback(
    (w: number) => {
      const v = CELL_DESIGN.indexOf(w as (typeof CELL_DESIGN)[number]);
      const c = cols ?? (v >= 0 ? CELL_COLS[v] : CELL_COLS[0]);
      const lastRow = Math.floor((n - 1) / c);
      return layoutMultiple({ series: s, t, scale, first: k % c === 0, bottom: Math.floor(k / c) === lastRow }, w);
    },
    [s, t, scale, cols, k, n],
  );
  const pc = useMemo(() => relative(s.prices), [s.prices]);
  const on = active !== null && active < t.length;
  const name = `SN${s.netuid} ${s.name}`;
  return (
    <div className={`sm-cell${on ? " is-on" : ""}`}>
      <div className="sm-h">
        <span className="sm-name" title={name}>
          <span className="sm-sn">{`SN${s.netuid}`}</span>
          {s.name}
        </span>
        <span className="sm-v">
          {on ? <span className="sm-k">{utcDay(t[active])}</span> : null}
          <SubnetChange value={on ? pc[active] : s.ch30} />
        </span>
      </div>
      <ChartFigure
        id={`sm-${s.netuid}`}
        question={`${name}, 30 days`}
        answer={`30 days ${typeof s.ch30 === "number" ? `${(s.ch30 * 100).toFixed(1)}%` : s.ch30 === "new" ? "new" : "n/a"}, 7 days ${typeof s.ch7 === "number" ? `${(s.ch7 * 100).toFixed(1)}%` : s.ch7 === "new" ? "new" : "n/a"}`}
        label={`${name}, alpha price change over 30 days.`}
        layout={layout}
        design={CELL_DESIGN}
        className="bt-ts"
        active={active}
        onActive={props.onActive}
        tip={props.tip}
        focusStart="last"
      />
    </div>
  );
}

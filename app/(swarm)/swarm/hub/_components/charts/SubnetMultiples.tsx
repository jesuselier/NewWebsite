"use client";

import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import type { SubnetSeries } from "@/lib/hub/btHistory";
import { layoutMultiple, relative, sharedScale, type MultiplesScale } from "@/lib/hub/charts/multiples";
import { sig, utcDay } from "@/lib/hub/format";
import ChartFigure from "./ChartFigure";
import { SubnetChange } from "./SubnetText";
import { useChartWidth } from "./useChartWidth";

export type SubnetMultiplesProps = {
  /** The shared frame: one time (ms) per reading, oldest first (archive samples, then the live snapshot if newer). */
  t: number[];
  /** The ten largest subnets by market cap, prices on the frame (null: no reading). */
  series: SubnetSeries[];
  question: string;
  answer: string;
};

/**
 * The cell plot widths the server lays out (ChartFigure `design`), one per panel body range, and the grid's columns
 * there (charts-bittensor.css): 5 columns from an 880 px body (1,440 px screens: a 182 px plot), 2 from 600 px (334 px
 * at the 760 design), 2 on phones (140 px). Ten panels as 5 x 2 or 2 x 5, never with an orphan in a last row.
 */
const CELL_DESIGN = [182, 334, 140] as const;
const CELL_COLS = [5, 2, 2] as const;

/**
 * Largest subnets, 30 days (BUILD-SPEC 7.6): ten small multiples on one shared % scale, a synced crosshair (hovering
 * or stepping through one panel moves every panel to that reading, and every header shows that day's change and
 * price), gridline labels in the first column only. Each panel is its own tab stop (arrows step the days).
 */
export default function SubnetMultiples({ t, series, question, answer }: SubnetMultiplesProps) {
  const scale = useMemo(() => sharedScale(series, t), [series, t]);
  const [grid, gridW] = useChartWidth<HTMLDivElement>();
  const [cols, setCols] = useState<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el || gridW === null) return;
    const n = getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length;
    setCols(n > 0 ? n : null);
  }, [grid, gridW]);
  // the tooltip card only where there is room for it beside the plot; phones read the headers
  const tips = gridW === null || gridW >= 560;
  return (
    <div ref={grid} className="sm" role="group" aria-label={`${question} ${answer}`}>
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
          <span className="sm-k">{on ? utcDay(t[active]) : "30D"}</span>
          <SubnetChange value={on ? pc[active] : s.ch30} />
        </span>
      </div>
      <div className="sm-s">
        <span className="sm-p">{on ? (s.prices[active] === null ? "no reading" : `${sig(s.prices[active], 4)} TAO`) : `${sig(s.priceTao, 4)} TAO`}</span>
        {on ? null : (
          <span className="sm-7">
            <span className="sm-k">7D</span>
            <SubnetChange value={s.ch7} />
          </span>
        )}
      </div>
      <ChartFigure
        id={`sm-${s.netuid}`}
        question={`${name}: alpha price change over 30 days`}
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

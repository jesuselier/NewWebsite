"use client";

import { useCallback, useMemo, useState } from "react";
import {
  FLOW_WINDOWS,
  firstFlowWindow,
  layoutFlowBars,
  layoutFlowDays,
  stakeFlowAnswer,
  stakeFlowFromWire,
  stakeFlowTiles,
  type FlowWin,
  type StakeFlowWire,
} from "@/lib/hub/charts/stakeFlow";
import { liveTaoUsd } from "@/lib/hub/live";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import HowTo, { ChartMore } from "./HowTo";
import Legend from "./Legend";
import Seg from "./Seg";
import StatTiles, { TileUnit } from "./StatTiles";
import TableView from "./TableView";

export type StakeFlowProps = {
  /** The four windows' views, the server's (lib/hub/charts/stakeFlow.ts stakeFlowViews), as the page sends them
   * (stakeFlowWire: the daily windows' days as columns, 30D as 90D's last days). */
  views: StakeFlowWire;
  /** The section's TAO price and when it was read (0: the chain's oracle), for the Net flow's dollars. */
  taoUsd: { px: number; at: number } | null;
  /** Root's share of all stake in the snapshot (the Root TAO tile's sub), null when unknown. */
  rootShare: number | null;
  title: string;
};

/**
 * Stake flow (Dec 14, 2026), dashboard style: four tiles for the chosen window (Net flow with its dollars at the live
 * TAO mid, In and out split with their subnet counts, Chain flow with the pools' change, Root TAO with root's share of
 * stake), the window toggle on the tiles' row, the key, then the chart: the 8 largest inflows and outflows for 1D and
 * 7D, daily bars of net subnet flow with root's daily change for 30D and 90D. Only the dollars move live. Never gold.
 * A window that is not whole (30D and 90D while the archive's day blocks fill) is shown in the toggle but never offered,
 * so no tile reads n/a; the first window is 1D, else the first whole one (firstFlowWindow).
 */
export default function StakeFlow({ views: wire, taoUsd, rootShare, title }: StakeFlowProps) {
  const views = useMemo(() => stakeFlowFromWire(wire), [wire]);
  const first = firstFlowWindow(views);
  const [win, setWin] = useState<FlowWin>(first);
  const options = FLOW_WINDOWS.map((w) => ({ value: w, label: w, disabled: w !== first && !views[w].ok }));
  const v = views[win];
  const hl = useLiveMids();
  const px = useMemo(() => (taoUsd ? liveTaoUsd(taoUsd.px, taoUsd.at, hl) : null), [taoUsd, hl]);
  const tiles = stakeFlowTiles(v, px, rootShare);
  const bars = v.bars;
  const days = v.days;
  const daily = win === "30D" || win === "90D";
  const layout = useCallback((w: number) => (daily ? layoutFlowDays(days ?? [], w) : layoutFlowBars(bars ?? [], w)), [daily, bars, days]);
  return (
    <>
      <div className="c-top">
        {/* a window with no tile (its read failed and no other window is whole) leaves no empty tile row */}
        {tiles.length > 0 && (
          <StatTiles
            items={tiles.map((t) => ({
              label: t.label,
              short: t.short,
              value:
                t.value === null ? null : t.unit ? (
                  <>
                    {t.value} <TileUnit>{t.unit}</TileUnit>
                  </>
                ) : (
                  t.value
                ),
              tone: t.tone,
              sub: t.sub,
              cols: t.cols
                ? t.cols.map((c) => ({
                    key: c.key,
                    short: c.short,
                    value:
                      c.value !== null && c.unit ? (
                        <>
                          {c.value} <TileUnit>{c.unit}</TileUnit>
                        </>
                      ) : (
                        c.value
                      ),
                    tone: c.tone,
                    sub: c.sub,
                  }))
                : undefined,
            }))}
          />
        )}
        <div className="ctrls">
          <Seg label="Window" options={options} value={win} onChange={setWin} />
        </div>
      </div>
      <div className="c-bar">
        <Legend
          label="Key"
          items={[
            { label: daily ? "Net in" : "Stake in", key: "long", shape: "rect" },
            { label: daily ? "Net out" : "Stake out", key: "short", shape: "rect" },
            ...(daily ? [{ label: "Root TAO", key: "cat1" as const, shape: "line" as const }] : []),
          ]}
        />
        <p className="c-unit">{daily ? "τ a day" : "τ, the largest 8 each way"}</p>
      </div>
      <ChartFigure
        id="flow-f"
        question={title}
        answer={stakeFlowAnswer(v)}
        layout={layout}
        design="full"
        className={daily ? "bt-ts bt-flow-days" : "bt-flow-bars"}
        focusStart={daily ? "last" : undefined}
      />
      <ChartMore how={<HowTo items={v.how} />} table={<TableView caption={v.table.caption} columns={v.table.columns} rows={v.table.rows} />} />
    </>
  );
}

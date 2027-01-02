"use client";

import { useCallback, useMemo, useState } from "react";
import {
  FLOW_WINDOWS,
  firstFlowWindow,
  layoutFlowDays,
  stakeFlowAnswer,
  stakeFlowFromWire,
  signedTao,
  stakeFlowTiles,
  type FlowBar,
  type FlowWin,
  type StakeFlowWire,
} from "@/lib/hub/charts/stakeFlow";
import { liveTaoUsd } from "@/lib/hub/live";
import Logo from "../../../subnets/_components/Logo";
import { useLiveMids } from "../liveData";
import ChartFigure from "./ChartFigure";
import { ChartMore } from "./HowTo";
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
  /** The subnets' logos (the version of each one's picture), for the names in the lists. */
  logos: [netuid: number, logo: string][];
  /** Root's share of all stake in the snapshot (the Root TAO tile's sub), null when unknown. */
  rootShare: number | null;
  title: string;
};

/**
 * Stake flow (Dec 14, 2026), dashboard style: four tiles for the chosen window (Net flow with its dollars at the live
 * TAO mid, In and out split with their subnet counts, Chain flow with the pools' change, Root TAO with root's share of
 * stake), the window toggle on the tiles' row, then for 1D and 7D the 8 largest inflows and the 8 largest outflows, two
 * lists side by side (Jan 2, 2027; until then one tall column of bars round a middle line, its names far from them), and for
 * 30D and 90D the key and daily bars of net subnet flow with root's daily change. Only the dollars move live. Never gold.
 * A window that is not whole (30D and 90D while the archive's day blocks fill) is shown in the toggle but never offered,
 * so no tile reads n/a; the first window is 1D, else the first whole one (firstFlowWindow).
 */
export default function StakeFlow({ views: wire, taoUsd, logos, rootShare, title }: StakeFlowProps) {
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
  const layout = useCallback((w: number) => layoutFlowDays(days ?? [], w), [days]);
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
      {daily ? (
        <>
          <div className="c-bar">
            <Legend
              label="Key"
              items={[
                { label: "Net in", key: "long", shape: "rect" },
                { label: "Net out", key: "short", shape: "rect" },
                { label: "Root TAO", key: "cat1", shape: "line" },
              ]}
            />
            <p className="c-unit">τ a day</p>
          </div>
          <ChartFigure id="flow-f" question={title} answer={stakeFlowAnswer(v)} layout={layout} design="full" className="bt-ts bt-flow-days" focusStart="last" />
        </>
      ) : (
        <FlowLists bars={bars ?? []} logos={logos} />
      )}
      <ChartMore table={<TableView caption={v.table.caption} columns={v.table.columns} rows={v.table.rows} />} />
    </>
  );
}

/** The largest inflows beside the largest outflows, all bars on one scale, so a side's length says how much more it is. */
function FlowLists({ bars, logos }: { bars: FlowBar[]; logos: StakeFlowProps["logos"] }) {
  const by = new Map(logos);
  const most = Math.max(1, ...bars.map((b) => Math.abs(b.tao)));
  if (!bars.length) return <div className="sh-none">No flows</div>;
  return (
    <div className="c-plot fl">
      {(["in", "out"] as const).map((way) => {
        const rows = bars.filter((b) => (way === "in" ? b.tao > 0 : b.tao < 0));
        return rows.length ? (
          <section key={way} data-way={way} aria-label={way === "in" ? "Most stake in" : "Most stake out"}>
            <h4>{way === "in" ? "Most stake in" : "Most stake out"}</h4>
            <ul>
              {rows.map((b) => (
                <li key={b.netuid}>
                  <Logo netuid={b.netuid} name={b.name || `SN${b.netuid}`} logo={by.get(b.netuid) ?? null} size={28} />
                  <b>{b.name || `SN${b.netuid}`}</b>
                  <i style={{ width: `${Math.max(0.5, (Math.abs(b.tao) / most) * 100).toFixed(1)}%` }} />
                  <span className="num">{`${signedTao(b.tao)}\u00a0τ`}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null;
      })}
    </div>
  );
}

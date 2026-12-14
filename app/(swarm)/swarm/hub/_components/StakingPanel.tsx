import { stakingAnswer, stakingHow, stakingTable, stakingTiles } from "@/lib/hub/charts/staking";
import { num } from "@/lib/hub/format";
import type { BittensorData, BtRoot, SourceResult } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import HowTo from "./charts/HowTo";
import StakingRoles from "./charts/StakingRoles";
import StatTiles from "./charts/StatTiles";
import TableView from "./charts/TableView";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";

/**
 * Staking (Dec 14, 2026, PLAN 3.5 and 3.6), primary `bittensor` (the 5-minute snapshot: totals, the root gate, what
 * each role is paid), secondary `btroot` (the hourly root metagraph: Hold half of root and its How lines, n/a in place
 * without it). Five tiles (the root yield split gross and after the largest take, after inflation, the root gate,
 * staked, hold half of root), the roles as bars in TAO a day, the table and How to read this. The snapshot's numbers
 * only: the live prices do not move it.
 */
export default function StakingPanel({
  d,
  asOf,
  btroot,
  renderedAt,
}: {
  d: BittensorData | null;
  asOf: number | null;
  btroot: SourceResult<BtRoot>;
  renderedAt: number;
}) {
  const st = d && d.staking ? d.staking : null;
  const n = d ? d.network : null;
  const root = btroot.ok ? btroot.data : null;
  const t = st && n ? stakingTiles(st, n.blockEmissionTao, root) : null;
  const roles = st ? st.roles : null;
  return (
    <ChartPanel
      id="staking"
      title="Staking"
      source="bittensor"
      liveAge={false}
      asOf={st ? asOf : null}
      renderedAt={renderedAt}
      unavailableText={BT_DOWN}
      width="full"
      className="bt-stake"
      tiles={
        t ? (
          <StatTiles
            items={[
              { label: "Root yield", value: null, sub: "a year, alpha at spot", cols: [{ key: "Gross", value: t.gross }, { key: t.takeKey, value: t.net }] },
              { label: "After inflation", value: t.afterInflation, tone: t.afterTone, sub: t.inflationSub },
              { label: "Root gate", value: t.gate, sub: t.gateSub ?? undefined },
              { label: "Staked", value: t.staked, sub: t.stakedSub ?? undefined },
              { label: "Hold half of root", short: "Hold half", value: t.half, sub: t.halfSub ?? undefined },
            ]}
          />
        ) : undefined
      }
      legend={roles ? <p className="c-unit">τ a day, alpha at spot</p> : undefined}
      table={
        roles && n ? (
          <TableView
            caption={`TAO a day each role is paid over ${num(roles.subnets)} subnets, alpha at spot, block ${num(n.block)}`}
            columns={[{ label: "Role" }, { label: "τ a day", numeric: true }, { label: "Share", numeric: true }]}
            rows={stakingTable(roles)}
          />
        ) : undefined
      }
      how={st && n && asOf !== null ? <HowTo items={stakingHow(st, n.block, asOf, n.blockEmissionTao, root)} /> : undefined}
    >
      {roles ? <StakingRoles roles={roles} summary={stakingAnswer(roles)} /> : <div className="bt-empty" aria-hidden="true" style={{ minHeight: "230px" }} />}
    </ChartPanel>
  );
}

import { stakingAnswer, stakingHow, stakingTable, stakingTiles } from "@/lib/hub/charts/staking";
import { num } from "@/lib/hub/format";
import { basketChange, type BtNet } from "@/lib/hub/supply";
import type { BittensorData, BtRoot, SourceResult } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import HowTo from "./charts/HowTo";
import StakingRoles from "./charts/StakingRoles";
import StatTiles from "./charts/StatTiles";
import TableView from "./charts/TableView";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";

/**
 * Staking (Dec 14, 2026, PLAN 3.5 and 3.6), primary `bittensor` (the 5-minute snapshot: totals, the root gate, what
 * each role is paid), secondary `btroot` (the hourly root metagraph: Hold half of root and its How lines; without it
 * that tile is left out, four tiles, never n/a). Five tiles (the root yield split, its keys "Root yield" and the
 * largest take, after inflation, the root gate, staked, hold half of root; lib/hub/charts/staking.ts stakingTiles),
 * the roles as bars in TAO a day, the table and How to read this. The snapshot's numbers only: the live prices do not
 * move it. Dec 14, 2026 (B3): How to read this adds the basket index's change over 30 days, from the archive's first 30D
 * day block (`btnet`, hub-bt-net-day-v1 and v2, the committed seed first; n/a until that entry is in).
 */
export default function StakingPanel({
  d,
  asOf,
  btroot,
  btnet,
  renderedAt,
}: {
  d: BittensorData | null;
  asOf: number | null;
  btroot: SourceResult<BtRoot>;
  btnet: SourceResult<BtNet>;
  renderedAt: number;
}) {
  const st = d && d.staking ? d.staking : null;
  const n = d ? d.network : null;
  const root = btroot.ok ? btroot.data : null;
  const t = st && n ? stakingTiles(st, n.blockEmissionTao, root) : null;
  const roles = st ? st.roles : null;
  const net = btnet.ok ? btnet.data : null;
  const from = net && net.d30.length ? net.d30[0] : null;
  const then = net && from !== null ? net.days.find((x) => x.block === from) : undefined;
  const basket30 = st && from !== null ? { change: basketChange(st.betaIndex, then), from, read: then !== undefined } : null;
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
          <StatTiles items={t.items} />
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
      how={st && n && asOf !== null ? <HowTo items={stakingHow(st, n.block, asOf, n.blockEmissionTao, root, basket30)} /> : undefined}
    >
      {roles ? <StakingRoles roles={roles} summary={stakingAnswer(roles)} /> : <div className="bt-empty" aria-hidden="true" style={{ minHeight: "230px" }} />}
    </ChartPanel>
  );
}

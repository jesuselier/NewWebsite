import { stakeFlowViews, stakeFlowWire } from "@/lib/hub/charts/stakeFlow";
import type { ScreenerRow } from "@/lib/hub/screener";
import { getSubnetRecent, lastSubnetRecent } from "@/lib/hub/sources-subnets";
import type { BtNet } from "@/lib/hub/supply";
import type { BittensorData, SourceResult } from "@/lib/hub/types";
import { WAIT_MS, capped } from "./capped";
import ChartPanel from "./charts/ChartPanel";
import StakeFlow from "./charts/StakeFlow";
import { screenerData } from "./screenerData";
import type { TaoUsd } from "./SubnetDetail";

const ARCHIVE_DOWN = "Unavailable. The Bittensor archive node did not answer, so no flows are shown.";

/**
 * Stake flow (Dec 14, 2026, PLAN 3.7, addendum "From P3"), primary the screener's 5-minute archive read (`bthist`,
 * hub-bt-recent-v9: 1D and 7D, each subnet's stake in minus stake out checked against its pool, plus the window's
 * chain flow and root change; 0 new requests), secondary the archive's day blocks (`btnet`, hub-bt-net-day-v1 and v2: 30D
 * and 90D, Root TAO 30D and root's share 30 days back). The read gets at most WAIT_MS more than the page's own sources
 * (capped.ts), else this instance's last good answer, as the screener. Tiles, the window toggle, the chart and the table
 * are the client part (charts/StakeFlow.tsx); only the Net flow's dollars move live. The views go
 * to the browser as stakeFlowWire has them (Dec 20, 2026: the daily windows' days as columns, 30D as 90D's last days).
 */
export default async function StakeFlowPanel({
  d,
  btnet,
  rows,
  histAsOf,
  taoUsd,
  renderedAt,
}: {
  d: BittensorData | null;
  btnet: SourceResult<BtNet>;
  /** The screener's rows and history time, the same the Subnet heatmap gets (its one computation has the logos). */
  rows: ScreenerRow[] | null;
  histAsOf: number | null;
  /** The section's one TAO price (BittensorSection taoUsd), or null without one. */
  taoUsd: TaoUsd | null;
  renderedAt: number;
}) {
  const [recent, scr] = await Promise.all([capped(getSubnetRecent(), WAIT_MS).then((r) => r ?? lastSubnetRecent()), rows ? screenerData(rows, histAsOf) : null]);
  const ok = recent && recent.ok ? recent : null;
  const net = btnet.ok ? btnet.data : null;
  // the day blocks give a window only once some are in (a cold cache has the plan and none)
  const netIn = net && net.days.length ? net : null;
  const st = d && d.staking ? d.staking : null;
  const rootShare = st && st.stakeTao !== null && st.stakeTao > 0 ? st.rootTao / st.stakeTao : null;
  const views =
    ok || netIn
      ? stakeFlowViews({
          flows: ok ? (ok.data.flows ?? null) : null,
          subnets: d ? d.subnets.map((s) => ({ netuid: s.netuid, name: s.name, poolTao: s.poolTao, registeredAt: s.registeredAt })) : null,
          net,
        })
      : null;
  // only those the two lists name
  const named = new Set(views ? [views["1D"], views["7D"]].flatMap((v) => v.bars ?? []).map((b) => b.netuid) : []);
  const logos = (scr?.items ?? []).flatMap((x): [number, string][] => (x.logo && named.has(x.netuid) ? [[x.netuid, x.logo]] : []));
  // the age note follows the 1D read (the default window), else the day blocks when only they are in
  const source = ok ? "bthist" : "btnet";
  const asOf = ok ? ok.asOf : netIn && btnet.ok ? btnet.asOf : null;
  return (
    <ChartPanel
      id="flows"
      title="Stake flow"
      source={source}
      liveAge={false}
      asOf={views ? asOf : null}
      renderedAt={renderedAt}
      unavailableText={ARCHIVE_DOWN}
      width="full"
      className="bt-flow"
    >
      {views ? <StakeFlow views={stakeFlowWire(views)} taoUsd={taoUsd} logos={logos} rootShare={rootShare} title="Stake flow" /> : <div className="bt-empty" aria-hidden="true" style={{ minHeight: "480px" }} />}
    </ChartPanel>
  );
}

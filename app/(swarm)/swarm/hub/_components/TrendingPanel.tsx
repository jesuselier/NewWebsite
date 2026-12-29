import { trendReadings } from "@/lib/hub/sources-trend";
import { trendMoves } from "@/lib/hub/trending";
import type { BittensorData, BtHistory, SourceResult } from "@/lib/hub/types";
import TrendingView, { type TrendingViewProps } from "./charts/TrendingView";
import PanelShell from "./PanelShell";
import type { TaoUsd } from "./SubnetDetail";
import { screenerData, subnetRows } from "./screenerData";

/**
 * The panel's props, or null without a chain snapshot. The readings (lib/hub/trending.ts): the hour by hour
 * prices of the last day (sources-trend.ts), the screener's own archive read (its head and its 1H and 4H anchors, so the
 * list agrees with the 1H and 4H columns), the snapshot, and the candles' hours in the gaps. The items are the screener's, one array on the page
 * (screenerData.ts).
 */
async function trending(bittensor: SourceResult<BittensorData>, bthist: SourceResult<BtHistory>, taoUsd: TaoUsd | null, renderedAt: number): Promise<TrendingViewProps | null> {
  if (!bittensor.ok) return null;
  const { subnets, network } = bittensor.data;
  const { rows, histAsOf } = subnetRows(bittensor, bthist);
  if (!rows) return null;
  const data = await screenerData(rows, histAsOf);
  const readings = await trendReadings(bittensor, data.recent ? data.recent.data : null, data.book);
  const registeredAt = new Map(subnets.map((s) => [s.netuid, s.registeredAt]));
  const times = readings.map((r) => r.ts);
  return {
    moves: trendMoves(readings, registeredAt),
    items: data.items,
    block: network.block,
    readAt: Math.max(...times),
    anchorTs: data.anchors,
    since: Math.min(...times),
    taoUsd,
    renderedAt,
  };
}

/**
 * Trending subnets (Dec 21, 2026, in the place of Fear & Greed): the subnets whose price moved over 5% within 1H or 4H,
 * newest move first (charts/TrendingView.tsx), live in the browser. Right under the screener since Dec 28, 2026.
 */
export default async function TrendingPanel({ bittensor, bthist, taoUsd, renderedAt }: { bittensor: SourceResult<BittensorData>; bthist: SourceResult<BtHistory>; /** The page's TAO price (null: none, amounts in TAO). */ taoUsd: TaoUsd | null; renderedAt: number }) {
  const trend = await trending(bittensor, bthist, taoUsd, renderedAt);
  return (
    <PanelShell
      id="trending"
      // a shared link to the panel's old anchor still lands here
      aliases={["sentiment-btc"]}
      title="Trending subnets"
      src="Bittensor chain"
      source="bittensor"
      asOf={trend && bittensor.ok ? bittensor.asOf : null}
      renderedAt={renderedAt}
      unavailableText="Unavailable. The Bittensor chain did not answer, so no numbers are shown."
      className="c-chart full snt"
    >
      {trend ? (
        <figure className="c-body" aria-labelledby="trending-t">
          <TrendingView {...trend} />
        </figure>
      ) : null}
    </PanelShell>
  );
}

import { anchorTimes } from "@/lib/hub/bittensorRecent";
import type { ScreenerRow } from "@/lib/hub/screener";
import ChartPanel from "./charts/ChartPanel";
import { SubnetHeatmapBody } from "./charts/Heatmap";
import { screenerData } from "./screenerData";
import type { Daily, TaoUsd } from "./SubnetDetail";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";

/**
 * Subnet heatmap (Bittensor, full width, after Sum of subnet prices and before the Subnet screener, the overview before
 * the detail): the screener's own items, no new reads (screenerData.ts, computed once per render for both: the 5-minute snapshot, the 5-minute archive read for 1H and 1D,
 * the identities for the logos, the 30-day history for 1W and the detail's 1M), so a tile, the screener's row and the
 * detail always show the same numbers.
 * Primary source: the Bittensor chain (the snapshot); 1H to 1D and 1W degrade in place (n/a, their window disabled)
 * only when their read is missing altogether; a 1H with no number on any subnet is hidden with the screener's column.
 */
export default async function SubnetHeatmap({
  rows,
  block,
  asOf,
  histAsOf,
  daily,
  taoUsd,
  renderedAt,
}: {
  /** The screener's rows, the same array the screener gets (null: the chain did not answer). */
  rows: ScreenerRow[] | null;
  /** The snapshot's block (the browser's live prices from a newer block move the tiles' colours). */
  block: number;
  /** The snapshot's read time. */
  asOf: number | null;
  /** When the archive history was read (null: none). */
  histAsOf: number | null;
  /** TAO paid to all subnets a day and the Emission share panel's TAO price, for the detail's TAO a day. */
  daily: Daily | null;
  /** The page's TAO price, for the detail's $ (null: τ only). */
  taoUsd: TaoUsd | null;
  renderedAt: number;
}) {
  const data = rows ? await screenerData(rows, histAsOf) : null;
  return (
    <ChartPanel
      id="subnet-heatmap"
      title="Subnet heatmap"
      source="bittensor"
      asOf={data ? asOf : null}
      renderedAt={renderedAt}
      unavailableText={BT_DOWN}
      width="full"
      className="hm hm-sn"
    >
      {data ? (
        <SubnetHeatmapBody
          items={data.items}
          block={block}
          monthT={data.monthT}
          recentAsOf={data.recent ? data.recent.asOf : null}
          recentAnchors={anchorTimes(data.recent ? data.recent.data : null)}
          histAsOf={data.histAsOf}
          daily={daily}
          taoUsd={taoUsd}
          hide={data.hide}
          flowOn={data.flowOn}
          title="Subnet heatmap"
        />
      ) : (
        <div className="hm-empty" aria-hidden="true" />
      )}
    </ChartPanel>
  );
}


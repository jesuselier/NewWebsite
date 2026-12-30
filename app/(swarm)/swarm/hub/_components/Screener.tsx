import { RECENT_SPANS } from "@/lib/hub/bittensorRecent";
import type { ScreenerRow } from "@/lib/hub/screener";
import { screenerData } from "./screenerData";
import ScreenerTable, { type RecentInfo } from "./ScreenerTable";
import type { Daily, TaoUsd } from "./SubnetDetail";

/**
 * Panel H body (server): every subnet in one table, price and change columns (BUILD-SPEC 7.9, hub v3). It takes the
 * page's rows (the 5-minute snapshot with the history's 7D and 30D) and adds, from the server-side cached loaders,
 * the 1H, 4H and 1D changes (lib/hub/sources-subnets.ts, every 5 minutes from the archive node), each subnet's logo and
 * links (its on-chain identity, hourly) and the week's candles for its Last 7 days
 * (screenerData.ts, shared with the Subnet heatmap); Vol 24H, Flow 1D, Vol/Cap and Root Prop come with the 1H to 1D
 * read. Columns screenerData hides (a 1H or 4H with no number, the Flow column when no subnet passed its pool check) go to the
 * table as `hide`; `taoUsd` is the page's TAO price for the τ or $ switch.
 * Visitors never call a node. The added loaders get at most WAIT_MS (screenerData.ts): a cold read that runs longer
 * leaves its columns at n/a for this render and keeps going after it.
 */
export default async function Screener({
  rows,
  block,
  hist,
  daily,
  taoUsd,
  base,
}: {
  rows: ScreenerRow[];
  /** The snapshot's block (the browser's live prices from a newer block move the numbers). */
  block: number;
  /** When the archive history was read (null: none). */
  hist: { asOf: number | null };
  /** TAO paid to all subnets a day and the Emission share panel's TAO price, for the detail's TAO a day. */
  daily: Daily | null;
  /** The page's TAO price (null: none, the $ button is disabled). */
  taoUsd: TaoUsd | null;
  /** The subnet pages' address on this host. */
  base: string;
}) {
  const { items, monthAnchors, recent, anchors, histAsOf, hide, flowOn, then } = await screenerData(rows, hist.asOf);
  const r = recent ? recent.data : null;
  const recentInfo: RecentInfo | null =
    r && recent
      ? {
          asOf: recent.asOf,
          head: r.head,
          anchors: RECENT_SPANS.map((s) => {
            const a = r.anchors.find((x) => x.key === s.key);
            return { key: s.key, block: a && a.prices ? a.block : null, ts: a && a.prices ? a.ts : null };
          }),
          flows: r.flows
            ? {
                head: r.flows.head,
                d1: flowOn.d1 && r.flows.from ? r.flows.from.block : null,
                w1: flowOn.w1 && r.flows.week ? r.flows.week.block : null,
              }
            : null,
        }
      : null;
  return (
    <ScreenerTable
      items={items}
      block={block}
      recent={recentInfo}
      anchorTs={anchors}
      monthAnchors={histAsOf !== null ? monthAnchors : null}
      histAsOf={histAsOf}
      daily={daily}
      taoUsd={taoUsd}
      then={then}
      hide={hide}
      base={base}
    />
  );
}

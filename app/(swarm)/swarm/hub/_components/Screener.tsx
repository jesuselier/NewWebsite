import { RECENT_SPANS } from "@/lib/hub/bittensorRecent";
import type { ScreenerRow } from "@/lib/hub/screener";
import { screenerData } from "./screenerData";
import ScreenerTable, { type RecentInfo } from "./ScreenerTable";

/**
 * Panel H body (server): every subnet in one table, price and change columns (BUILD-SPEC 7.9, hub v3). It takes the
 * page's rows (the 5-minute snapshot with the history's 7D and 30D) and adds, from the server-side cached loaders,
 * the 1H, 4H and 1D changes (lib/hub/sources-subnets.ts, every 5 minutes from the archive node), each subnet's logo and
 * links (its on-chain identity, hourly) and the 30-day daily prices for the row's chart and its Last 7 days line
 * (screenerData.ts, shared with the Subnet heatmap). Visitors never call a node. The added loaders get at most WAIT_MS (screenerData.ts): a cold
 * read that runs longer leaves its columns at n/a for this render and keeps going after it.
 */
export default async function Screener({
  rows,
  hist,
}: {
  rows: ScreenerRow[];
  /** When the archive history was read (null: none, or too old at render), and the page's render time. */
  hist: { asOf: number | null; renderedAt: number };
}) {
  const { items, monthT, weekFrom, recent, histAsOf } = await screenerData(rows, hist.asOf);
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
        }
      : null;
  return <ScreenerTable items={items} monthT={monthT} weekFrom={weekFrom} recent={recentInfo} histAsOf={histAsOf} renderedAt={hist.renderedAt} />;
}

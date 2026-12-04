import { RECENT_SPANS } from "@/lib/hub/bittensorRecent";
import { num, utcTime } from "@/lib/hub/format";
import type { ScreenerRow } from "@/lib/hub/screener";
import HowTo from "./charts/HowTo";
import { screenerData } from "./screenerData";
import ScreenerTable, { type RecentInfo } from "./ScreenerTable";
import type { Daily } from "./SubnetDetail";

/**
 * Panel H body (server): every subnet in one table, price and change columns (BUILD-SPEC 7.9, hub v3). It takes the
 * page's rows (the 5-minute snapshot with the history's 7D and 30D) and adds, from the server-side cached loaders,
 * the 1H, 4H and 1D changes (lib/hub/sources-subnets.ts, every 5 minutes from the archive node), each subnet's logo and
 * links (its on-chain identity, hourly) and the 30-day daily prices for the row's chart and its Last 7 days line
 * (screenerData.ts, shared with the Subnet heatmap); Vol 24h, Vol/Cap and Root Prop come with the 1H to 1D read.
 * Visitors never call a node. The added loaders get at most WAIT_MS (screenerData.ts): a cold read that runs longer
 * leaves its columns at n/a for this render and keeps going after it.
 */
export default async function Screener({
  rows,
  hist,
  daily,
}: {
  rows: ScreenerRow[];
  /** When the archive history was read (null: none, or too old at render), and the page's render time. */
  hist: { asOf: number | null; renderedAt: number };
  /** TAO paid to all subnets a day and the Emission share panel's TAO price, for the detail's TAO a day. */
  daily: Daily | null;
}) {
  const { items, monthT, weekFrom, monthAnchors, recent, histAsOf } = await screenerData(rows, hist.asOf);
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
  return (
    <ScreenerTable
      items={items}
      monthT={monthT}
      weekFrom={weekFrom}
      recent={recentInfo}
      monthAnchors={histAsOf !== null ? monthAnchors : null}
      histAsOf={histAsOf}
      daily={daily}
      renderedAt={hist.renderedAt}
    />
  );
}

/**
 * "How to read this" for the screener (the info icon, under the table): data lines only. The rows' shared data
 * (screenerData.ts, the same cached computation as the table's) gives the archive blocks behind Vol 24h and Root Prop.
 */
export async function ScreenerHow({ rows, histAsOf }: { rows: ScreenerRow[]; histAsOf: number | null }) {
  const { recent } = await screenerData(rows, histAsOf);
  const flows = recent && recent.data.flows ? recent.data.flows : null;
  return (
    <HowTo
      items={[
        { term: "Subnets", text: num(rows.length) },
        { term: "History", text: histAsOf === null ? "n/a" : utcTime(histAsOf) },
        { term: "1H 4H 1D", text: "archive blocks, read every 5 min" },
        { term: "1W 1M", text: "the daily archive history" },
        { term: "Vol 24h", text: flows && flows.from ? `archive blocks ${num(flows.from.block)} to ${num(flows.head)}` : "n/a" },
        { term: "Root Prop", text: flows ? `archive block ${num(flows.head)}` : "n/a" },
        { term: "Last 7 days", text: "daily archive prices, 1W block to now, coloured as 1W" },
        { term: "Chart", text: "1D hourly, 1W 6 hourly, 1M daily" },
        { term: "Logo", text: "the subnet's on-chain identity" },
      ]}
    />
  );
}

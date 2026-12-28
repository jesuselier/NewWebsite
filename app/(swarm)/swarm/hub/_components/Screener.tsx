import { RECENT_SPANS } from "@/lib/hub/bittensorRecent";
import { num, utcTime } from "@/lib/hub/format";
import type { ScreenerRow } from "@/lib/hub/screener";
import { leftOutOf } from "@/lib/hub/subnetFlows";
import { COST_SIZE, sizeWords } from "@/lib/hub/tradeCost";
import ScreenerHowLive from "./ScreenerHowLive";
import { screenerData } from "./screenerData";
import ScreenerTable, { type RecentInfo } from "./ScreenerTable";
import type { Daily, TaoUsd } from "./SubnetDetail";

/**
 * Panel H body (server): every subnet in one table, price and change columns (BUILD-SPEC 7.9, hub v3). It takes the
 * page's rows (the 5-minute snapshot with the history's 7D and 30D) and adds, from the server-side cached loaders,
 * the 1H, 4H and 1D changes (lib/hub/sources-subnets.ts, every 5 minutes from the archive node), each subnet's logo and
 * links (its on-chain identity, hourly) and the 30-day daily prices for the row's chart and its Last 7 days line
 * (screenerData.ts, shared with the Subnet heatmap); Vol 24h, Flow 1D, Vol/Cap and Root Prop come with the 1H to 1D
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
}) {
  const { items, monthT, weekFrom, monthAnchors, recent, anchors, histAsOf, hide, flowOn } = await screenerData(rows, hist.asOf);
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
      monthT={monthT}
      weekFrom={weekFrom}
      recent={recentInfo}
      anchorTs={anchors}
      monthAnchors={histAsOf !== null ? monthAnchors : null}
      histAsOf={histAsOf}
      daily={daily}
      taoUsd={taoUsd}
      hide={hide}
    />
  );
}

/**
 * "How to read this" for the screener (the info icon, under the table): data lines only. The rows' shared data
 * (screenerData.ts, the same cached computation as the table's) gives the archive blocks behind Vol 24h and Root Prop;
 * `block` is the snapshot's (the pool behind Cost 100τ). The open row's costs join them in the browser (ScreenerHowLive).
 */
export async function ScreenerHow({ rows, histAsOf, block }: { rows: ScreenerRow[]; histAsOf: number | null; block: number }) {
  const { items: subnets, recent, flowOn } = await screenerData(rows, histAsOf);
  const flows = recent && recent.data.flows ? recent.data.flows : null;
  return (
    <ScreenerHowLive
      items={[
        { term: "Subnets", text: num(rows.length) },
        { term: "History", text: histAsOf === null ? "n/a" : utcTime(histAsOf) },
        { term: "Price", text: "every subnet's alpha price at the newest block, live" },
        { term: "1H 4H 1D", text: "the price against recent archive blocks" },
        { term: "1W 1M", text: "the price against the daily archive history" },
        { term: "MCap", text: "the price times the alpha supply of the chain snapshot" },
        { term: "τ or $", text: "Price, MCap, Vol 24h, Liquidity and Flow at the TAO price, live; changes stay in τ" },
        { term: "Order", text: "rows and Cap # as of the page's last refresh" },
        { term: "Vol 24h", text: flows && flows.from ? `archive blocks ${num(flows.from.block)} to ${num(flows.head)}` : "n/a" },
        ...(flows && flows.from && flowOn.d1 ? [{ term: "Flow 1D", text: `stake in minus stake out, archive blocks ${num(flows.from.block)} to ${num(flows.head)}` }] : []),
        ...(flows && flows.week && flowOn.w1 ? [{ term: "Flow 7D", text: `in a subnet's detail, archive blocks ${num(flows.week.block)} to ${num(flows.head)}` }] : []),
        // the subnets a window's pool check left out (their Flow cell empty): a pool off by over 1 τ and 1% of the flow
        // with no short on the books (lib/hub/subnetFlows.ts); a subnet whose pool a short moved keeps its flow
        ...(flows && flowOn.d1 && leftOutOf(flows, "d1").length ? [{ term: "Flow 1D left out", text: leftOutOf(flows, "d1").map((n) => `SN${n}`).join(", ") }] : []),
        ...(flows && flowOn.w1 && leftOutOf(flows, "w1").length ? [{ term: "Flow 7D left out", text: leftOutOf(flows, "w1").map((n) => `SN${n}`).join(", ") }] : []),
        { term: "Root Prop", text: flows ? `archive block ${num(flows.head)}` : "n/a" },
        { term: "Last 7 days", text: "daily archive prices, 1W block to now, coloured as 1W" },
        { term: "Chart", text: "1D hourly, 1W 6 hourly, 1M daily" },
        { term: "Logo", text: "the subnet's on-chain identity" },
        // B4 (Dec 15, 2026): the detail's Cost 100τ; the open row's 10, 100 and 1,000 τ follow (ScreenerHowLive). One
        // line from a 390 px phone, two at 320 px with the block number never alone on the second (Dec 15 review: "pool
        // at block" then "9,724,349" alone at 390 and 1,440 px)
        ...(subnets.some((s) => s.tc) ? [{ term: `Cost ${COST_SIZE} τ`, text: `${sizeWords(COST_SIZE)} buy against spot, fee in, block\u00a0${num(block)}` }] : []),
      ]}
    />
  );
}

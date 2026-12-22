import { anchorTimes } from "@/lib/hub/bittensorRecent";
import { marketCoins } from "@/lib/hub/market";
import { getTrendReadings } from "@/lib/hub/sources-trend";
import { trendMoves, type TrendReading } from "@/lib/hub/trending";
import type { BittensorData, BtHistory, MarksData, SourceResult } from "@/lib/hub/types";
import TrendingView, { type TrendingViewProps } from "./charts/TrendingView";
import MarketHeatmap from "./MarketHeatmap";
import PanelShell from "./PanelShell";
import { screenerData, subnetRows } from "./screenerData";
import Section from "./Section";

/**
 * The Trending panel's props, or null without a chain snapshot. The readings (lib/hub/trending.ts): the hour by hour
 * prices of the last day (sources-trend.ts), the screener's own archive read (its head and its 1H and 4H anchors, so the
 * list agrees with the 1H and 4H columns) and the snapshot. The items are the screener's, one array on the page
 * (screenerData.ts).
 */
async function trending(bittensor: SourceResult<BittensorData>, bthist: SourceResult<BtHistory>, renderedAt: number): Promise<TrendingViewProps | null> {
  if (!bittensor.ok) return null;
  const { subnets, network } = bittensor.data;
  const { rows, histAsOf } = subnetRows(bittensor, bthist);
  if (!rows) return null;
  const [data, grid] = await Promise.all([screenerData(rows, histAsOf), getTrendReadings(network.block)]);
  const recent = data.recent ? data.recent.data : null;
  const readings: TrendReading[] = [
    ...grid,
    ...(recent ? recent.anchors.flatMap((a) => (a.prices && a.key !== "d1" ? [{ block: a.block, ts: a.ts, prices: a.prices }] : [])) : []),
    ...(recent ? [{ block: recent.head, ts: recent.headTs, prices: recent.prices }] : []),
    { block: network.block, ts: bittensor.asOf, prices: subnets.flatMap((s) => (s.priceTao !== null && s.priceTao > 0 ? [[s.netuid, s.priceTao] as [number, number]] : [])) },
  ];
  const registeredAt = new Map(subnets.map((s) => [s.netuid, s.registeredAt]));
  const times = readings.map((r) => r.ts);
  return {
    moves: trendMoves(readings, registeredAt),
    items: data.items,
    block: network.block,
    readAt: Math.max(...times),
    anchorTs: anchorTimes(recent),
    since: Math.min(...times),
    renderedAt,
  };
}

/** The page title's Updated stamp: the crypto heatmap's time, live with its marks, else the chain snapshot's. */
export function headAt(marks: SourceResult<MarksData>, bittensor: SourceResult<BittensorData>): { at: number | null; live?: "marks" } {
  const heatAt = marks.ok && marketCoins(marks.data.coins).length ? marks.asOf : null;
  return heatAt !== null ? { at: heatAt, live: "marks" } : { at: bittensor.ok ? bittensor.asOf : null };
}

/**
 * Market sentiment, the hub's first section: two full-width panels, the Crypto heatmap (MarketHeatmap.tsx, Hyperliquid's
 * marks, its own state; Jesus, Dec 17, 2026: "put crypto heatmap at the top"), then Trending subnets. Its heading is for
 * screen readers only since Dec 22, 2026: the page's title line right above the heatmap carries the Updated stamp, which
 * is the heatmap's (headAt).
 *
 * Trending subnets (Dec 21, 2026, in the place of Fear & Greed; alone in its panel since the Perps and ETH/BTC tabs
 * went, Jesus, the same day): the subnets whose price moved over 5% within 1H or 4H, newest move first (trending above,
 * charts/TrendingView.tsx), live in the browser. The sidebar and the phone menu link straight to it (Sidebar.tsx). The
 * macro calendar is the heatmap panel's (MarketHeatmap.tsx). Every definition is in the info disclosures and the footer's Sources
 * and method.
 */
export default async function SentimentSection({
  bittensor,
  bthist,
  marks,
  renderedAt,
}: {
  bittensor: SourceResult<BittensorData>;
  bthist: SourceResult<BtHistory>;
  marks: SourceResult<MarksData>;
  renderedAt: number;
}) {
  const trend = await trending(bittensor, bthist, renderedAt);
  const asOf = trend && bittensor.ok ? bittensor.asOf : null;
  return (
    <Section id="sentiment" title="Market sentiment" updated={null} quiet>
      {/* the crypto heatmap first, the page's first panel (Jesus, Dec 17, 2026) */}
      <MarketHeatmap marks={marks} renderedAt={renderedAt} />
      <PanelShell
        id="trending"
        // a shared link to the panel's old anchor still lands here
        aliases={["sentiment-btc"]}
        title="Trending subnets"
        src="Bittensor chain"
        source="bittensor"
        asOf={asOf}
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
    </Section>
  );
}

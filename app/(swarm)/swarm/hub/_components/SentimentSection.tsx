import { anchorTimes } from "@/lib/hub/bittensorRecent";
import type { BtcDaily } from "@/lib/hub/btcDaily";
import { ethBtcDown, ethBtcSeries, type EthNow } from "@/lib/hub/charts/ethBtc";
import { perpRows, perpRowsForPage } from "@/lib/hub/charts/perps";
import { SNT_VIEWS } from "@/lib/hub/charts/sntViews";
import { marketCoins, shownPx } from "@/lib/hub/market";
import { getPerpRates } from "@/lib/hub/sources";
import { getEthDaily } from "@/lib/hub/sources-sentiment";
import { getTrendReadings } from "@/lib/hub/sources-trend";
import { trendMoves, type TrendReading } from "@/lib/hub/trending";
import type { BittensorData, BtHistory, MarksData, SourceId, SourceResult } from "@/lib/hub/types";
import EthBtcView from "./charts/EthBtcView";
import MacroTable from "./charts/MacroTable";
import PerpsView from "./charts/PerpsView";
import SntTabs from "./charts/SntTabs";
import TrendingView, { type TrendingViewProps } from "./charts/TrendingView";
import MarketHeatmap from "./MarketHeatmap";
import PanelShell from "./PanelShell";
import { screenerData, subnetRows } from "./screenerData";
import Section from "./Section";

const PANEL_ID = "trending";
const TREND_DOWN = "Unavailable. The Bittensor chain did not answer.";
const PERPS_DOWN = "Unavailable. Hyperliquid's perps did not answer.";
// the marks entry was written before it carried the funding rates (lib/hub/sources.ts getPerpRates, "not-built"; no
// hub-marks-v5 entry is, so this is a guard): Hyperliquid did answer, so the line never says it did not
const PERPS_NEXT = "Unavailable until the next Hyperliquid read.";
const ALL_DOWN = "Unavailable. The Bittensor chain and Hyperliquid did not answer.";

/** A view's own Unavailable line, in the view's place (the other views keep their numbers). */
function Down({ text }: { text: string }) {
  return (
    <div className="snt-down" role="status">
      {text}
    </div>
  );
}

/**
 * The Trending view's props, or null without a chain snapshot. The readings (lib/hub/trending.ts): the hour by hour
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

/**
 * Market sentiment, the hub's first section: two full-width panels, the Crypto heatmap (MarketHeatmap.tsx, Hyperliquid's
 * marks, its own state; Jesus, Dec 17, 2026: "put crypto heatmap at the top"), then Trending (Dec 21, 2026, in the place
 * of Fear & Greed). The section's Updated stamp is the heatmap's; the heatmap names its own read's time in its source
 * line.
 *
 * The Trending panel switches in place between three views (Dec 15, 2026; lib/hub/charts/sntViews.ts): tabs at
 * the top of its body (SntTabs, native radios, shown by CSS, so no JavaScript is needed and the page stays static),
 * the views stacked in one grid cell under them (only the checked one visible; the cell is as tall as the tallest, so
 * a switch never moves the page), and the macro calendar (MacroTable) under every view. The header's title and source
 * line follow the view. Each view has its own How to read this, its own source line and its own Unavailable line; the
 * panel is covered only when no view has data.
 * - Trending (the server's first view): the subnets whose price moved over 5% within 1H or 4H, newest move first
 *   (trending above, charts/TrendingView.tsx), live in the browser.
 * - Perps: Hyperliquid's main market at the marks read (every 10 minutes), with each perp's funding rate from the same
 *   answer (getPerpRates: no request of its own).
 * - ETH/BTC: Hyperliquid's ETH daily closes (getEthDaily, hourly) over its BTC daily closes, the marks' ETH and BTC
 *   mids for today, live in the browser.
 * The panel's time (its age note) is the first view's with data. Every definition is in the info disclosures and the
 * footer's Sources and method.
 */
export default async function SentimentSection({
  bittensor,
  bthist,
  btc,
  marks,
  renderedAt,
}: {
  bittensor: SourceResult<BittensorData>;
  bthist: SourceResult<BtHistory>;
  btc: SourceResult<BtcDaily>;
  marks: SourceResult<MarksData>;
  renderedAt: number;
}) {
  // the views' own reads: the funding rates ride on the marks entry the page has already read (one read per render),
  // ETH's daily closes are an hourly entry of their own, and so are Trending's hours of prices (the page starts both)
  const [rates, eth, trend] = await Promise.all([getPerpRates(), getEthDaily(), trending(bittensor, bthist, renderedAt)]);

  // ---------- Perps: every listed perp but TAO's with its funding rate, largest open interest first (its open interest
  // and volume sent to six significant digits where nothing shown changes, perpRowsForPage)
  const perps = marks.ok && rates.ok ? perpRowsForPage(perpRows(marks.data.coins, rates.data.rates)) : null;
  const perpsAsOf = perps && rates.ok ? rates.asOf : null;

  // ---------- ETH/BTC: completed days both reads have; ETH and BTC now from the marks (with their marks 24 hours ago)
  const series = eth.ok && btc.ok ? ethBtcSeries(eth.data.days, eth.asOf, btc.data.days, btc.asOf) : null;
  const coin = (name: string) => (marks.ok ? marks.data.coins.find((c) => c.coin === name) : undefined);
  const ethCoin = coin("ETH");
  const btcCoin = coin("BTC");
  const ethNow: EthNow | null =
    ethCoin && btcCoin && marks.ok ? { eth: shownPx(ethCoin), btc: shownPx(btcCoin), at: marks.asOf, ethPrev: ethCoin.prevDayPx, btcPrev: btcCoin.prevDayPx } : null;
  const ethAsOf = series && eth.ok && btc.ok ? Math.min(eth.asOf, btc.asOf) : null;

  const time: { source: SourceId; asOf: number | null } = trend && bittensor.ok
    ? { source: "bittensor", asOf: bittensor.asOf }
    : perpsAsOf !== null
      ? { source: "marks", asOf: perpsAsOf }
      : { source: "sentiment", asOf: ethAsOf };
  // the section's Updated stamp follows the crypto heatmap, its first panel (Dec 17, 2026), live with the heatmap's own
  // source line; the Trending panel's time when the heatmap has no data
  const heatAt = marks.ok && marketCoins(marks.data.coins).length ? marks.asOf : null;
  return (
    <Section id="sentiment" title="Market sentiment" updated={heatAt ?? time.asOf} live={heatAt !== null ? "marks" : undefined}>
      {/* the crypto heatmap first, the page's first panel (Jesus, Dec 17, 2026) */}
      <MarketHeatmap marks={marks} renderedAt={renderedAt} />
      <PanelShell
        id={PANEL_ID}
        // a shared link to the panel's old anchor still lands here
        aliases={["sentiment-btc"]}
        // one span per view, the checked view's shown (charts-sentiment.css); each view's figure is labelled by its own.
        // A space between the spans (Dec 16, 2026) so the h3's text reads "Trending subnets Perps ETH/BTC", not one run
        // together word; it is never drawn (collapsed at a line's start and end, and dropped in the phones' flex row)
        title={SNT_VIEWS.flatMap((v, i) => [
          i > 0 ? " " : null,
          <span key={v.id} className="snt-t" data-v={v.id} id={`${PANEL_ID}-t-${v.id}`}>
            {v.title ?? v.label}
          </span>,
        ])}
        source={time.source}
        asOf={time.asOf}
        renderedAt={renderedAt}
        unavailableText={ALL_DOWN}
        className="c-chart full snt"
      >
        <SntTabs views={SNT_VIEWS} />
        <div className="snt-vs">
          <figure className="c-body snt-v" data-v="trend" aria-labelledby={`${PANEL_ID}-t-trend`}>
            {trend ? (
              <>
                <p className="p-meta snt-src">Bittensor chain</p>
                <TrendingView {...trend} />
              </>
            ) : (
              <Down text={TREND_DOWN} />
            )}
          </figure>
          <figure className="c-body snt-v" data-v="perps" aria-labelledby={`${PANEL_ID}-t-perps`}>
            {perps && perpsAsOf !== null ? (
              <>
                <p className="p-meta snt-src">Hyperliquid perps</p>
                <PerpsView rows={perps} asOf={perpsAsOf} title="Funding rates of the largest Hyperliquid perps" />
              </>
            ) : (
              <Down text={!rates.ok && rates.reason === "not-built" ? PERPS_NEXT : PERPS_DOWN} />
            )}
          </figure>
          <figure className="c-body snt-v" data-v="ethbtc" aria-labelledby={`${PANEL_ID}-t-ethbtc`}>
            {series ? (
              <>
                <p className="p-meta snt-src">Hyperliquid</p>
                <EthBtcView series={series} now={ethNow} title="ETH priced in BTC" />
              </>
            ) : (
              <Down text={ethBtcDown(eth.ok, btc.ok)} />
            )}
          </figure>
        </div>
        <div className="snt-mac">
          <MacroTable renderedAt={renderedAt} />
        </div>
      </PanelShell>
    </Section>
  );
}

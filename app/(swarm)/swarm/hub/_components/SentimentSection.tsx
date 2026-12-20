import { DAY_MS } from "@/lib/hub/candles";
import { ethBtcDown, ethBtcSeries, type EthNow } from "@/lib/hub/charts/ethBtc";
import { perpRows, perpRowsForPage } from "@/lib/hub/charts/perps";
import { SNT_VIEWS } from "@/lib/hub/charts/sntViews";
import { recordClose, type PriceAt } from "@/lib/hub/cycle";
import { fngTiles, joinDays, packDays, type BtcDaily, type FngData } from "@/lib/hub/fng";
import { liveBtcDays } from "@/lib/hub/live";
import { marketCoins, shownPx } from "@/lib/hub/market";
import { getPerpRates } from "@/lib/hub/sources";
import { getEthDaily } from "@/lib/hub/sources-sentiment";
import type { MarksData, SourceResult } from "@/lib/hub/types";
import EthBtcView from "./charts/EthBtcView";
import MacroTable from "./charts/MacroTable";
import PerpsView from "./charts/PerpsView";
import SentimentChart from "./charts/SentimentChart";
import SntTabs from "./charts/SntTabs";
import MarketHeatmap from "./MarketHeatmap";
import PanelShell from "./PanelShell";
import Section from "./Section";

const PANEL_ID = "sentiment-btc";
const FNG_DOWN = "Unavailable. alternative.me did not answer, so no readings are shown.";
const PERPS_DOWN = "Unavailable. Hyperliquid's perps did not answer.";
// the marks entry was written before it carried the funding rates (lib/hub/sources.ts getPerpRates, "not-built"; no
// hub-marks-v5 entry is, so this is a guard): Hyperliquid did answer, so the line never says it did not
const PERPS_NEXT = "Unavailable until the next Hyperliquid read.";
const ALL_DOWN = "Unavailable. alternative.me and Hyperliquid did not answer, so no readings are shown.";

/** A view's own Unavailable line, in the view's place (the other views keep their numbers). */
function Down({ text }: { text: string }) {
  return (
    <div className="snt-down" role="status">
      {text}
    </div>
  );
}

/**
 * Market sentiment, the hub's first section: two full-width panels, the Crypto heatmap (MarketHeatmap.tsx, Hyperliquid's
 * marks, its own state), then Fear & Greed (Jesus, Dec 17, 2026: "put crypto heatmap at the top, fear & greed index at
 * the bottom"; until then Fear & Greed came first). The section's Updated stamp stays Fear & Greed's time; the heatmap
 * names its own read's time in its source line.
 *
 * The Fear & Greed panel switches in place between three views (Dec 15, 2026; lib/hub/charts/sntViews.ts): tabs at
 * the top of its body (SntTabs, native radios, shown by CSS, so no JavaScript is needed and the page stays static),
 * the views stacked in one grid cell under them (only the checked one visible; the cell is as tall as the tallest, so
 * a switch never moves the page), and the macro calendar (MacroTable) under every view. The header's title and source
 * line follow the view. Each view has its own How to read this and table, its own source line and its own Unavailable
 * line; the panel is covered only when no view has data.
 * - Fear & Greed (the server's first view): alternative.me's readings (the tiles), the BTC daily closes (the plot, the
 *   cycle tiles' record close and month open) and the marks' BTC mid (their "now"). Without the closes the tiles still
 *   show and the plot is an empty frame.
 * - Perps: Hyperliquid's main market at the marks read (every 10 minutes), with each perp's funding rate from the same
 *   answer (getPerpRates: no request of its own).
 * - ETH/BTC: Hyperliquid's ETH daily closes (getEthDaily, hourly) over the BTC daily closes above, the marks' ETH and
 *   BTC mids for today, live in the browser.
 * The panel's time (its age note) is Fear & Greed's, the older of its two reads, else the first view with data. The
 * source names sit in the header (alternative.me's terms ask for attribution next to the data); every definition is
 * in the info disclosures and the footer's Sources and method.
 */
export default async function SentimentSection({
  fng,
  btc,
  marks,
  renderedAt,
}: {
  fng: SourceResult<FngData>;
  btc: SourceResult<BtcDaily>;
  marks: SourceResult<MarksData>;
  renderedAt: number;
}) {
  // the views' own reads: the funding rates ride on the marks entry the page has already read (one read per render),
  // ETH's daily closes are an hourly entry of their own
  const [rates, eth] = await Promise.all([getPerpRates(), getEthDaily()]);

  // ---------- Fear & Greed
  const f = fng.ok ? fng.data : null;
  const b = btc.ok ? btc.data : null;
  const fngAsOf = fng.ok ? (btc.ok ? Math.min(fng.asOf, btc.asOf) : fng.asOf) : null;
  const tiles = f ? fngTiles(f.days) : null;
  const joined = f && b ? joinDays(f.days, b.days) : [];
  const lastBtc = b && b.days.length ? b.days[b.days.length - 1] : null;
  // the last close is today's while its UTC day had not ended when Hyperliquid was read
  const partial = lastBtc !== null && btc.ok && (lastBtc[0] + 1) * DAY_MS > btc.asOf;
  // the BTC cycle tiles (lib/hub/cycle.ts): BTC now is the marks read's BTC mid (the price the live mids keep current,
  // as the crypto heatmap's BTC tile), else today's open close from the daily read; the record close over closed days;
  // the month opens the tiles can need (this month's, and last month's while a page from the month before is open)
  const btcCoin = marks.ok ? marks.data.coins.find((c) => c.coin === "BTC") : undefined;
  const now: PriceAt | null =
    btcCoin && marks.ok ? { px: shownPx(btcCoin), at: marks.asOf } : partial && lastBtc && btc.ok ? { px: lastBtc[1], at: btc.asOf } : null;
  const cycle = { now, record: b ? recordClose(b.days, partial) : null, opens: b && Array.isArray(b.opens) ? b.opens.slice(-2) : [] };
  // the plot's open day at that same BTC mid when it is newer than the daily read and of the same UTC day (the step the
  // browser takes with each live mid, liveBtcDays), so the server HTML's last close and the cycle tiles read one price
  // (Dec 14, 2026: the hourly close and the minute's mid were up to an hour apart without JavaScript)
  const mid = btcCoin && marks.ok ? { t: marks.asOf, mids: new Map([["BTC", shownPx(btcCoin)]]) } : null;
  const days = btc.ok ? liveBtcDays(joined, partial, btc.asOf, mid) : joined;
  const daysAt = days !== joined && mid ? mid.t : btc.ok ? btc.asOf : 0;

  // ---------- Perps: every listed perp but TAO's with its funding rate, largest open interest first (its open interest
  // and volume sent to six significant digits where nothing shown changes, perpRowsForPage)
  const perps = marks.ok && rates.ok ? perpRowsForPage(perpRows(marks.data.coins, rates.data.rates)) : null;
  const perpsAsOf = perps && rates.ok ? rates.asOf : null;

  // ---------- ETH/BTC: completed days both reads have; ETH and BTC now from the marks (with their marks 24 hours ago)
  const series = eth.ok && btc.ok ? ethBtcSeries(eth.data.days, eth.asOf, btc.data.days, btc.asOf) : null;
  const ethCoin = marks.ok ? marks.data.coins.find((c) => c.coin === "ETH") : undefined;
  const ethNow: EthNow | null =
    ethCoin && btcCoin && marks.ok ? { eth: shownPx(ethCoin), btc: shownPx(btcCoin), at: marks.asOf, ethPrev: ethCoin.prevDayPx, btcPrev: btcCoin.prevDayPx } : null;
  const ethAsOf = series && eth.ok && btc.ok ? Math.min(eth.asOf, btc.asOf) : null;

  const asOf = fngAsOf ?? ethAsOf ?? perpsAsOf;
  // the section's Updated stamp follows the crypto heatmap, its first panel (Dec 17, 2026), live with the heatmap's own
  // source line; Fear & Greed's time when the heatmap has no data. The Fear & Greed panel keeps its own time (asOf)
  const heatAt = marks.ok && marketCoins(marks.data.coins).length ? marks.asOf : null;
  return (
    <Section id="sentiment" title="Market sentiment" updated={heatAt ?? asOf} live={heatAt !== null ? "marks" : undefined}>
      {/* the crypto heatmap first, the page's first panel (Jesus, Dec 17, 2026: "put crypto heatmap at the top, fear &
          greed index at the bottom") */}
      <MarketHeatmap marks={marks} renderedAt={renderedAt} />
      <PanelShell
        id={PANEL_ID}
        // one span per view, the checked view's shown (charts-sentiment.css); each view's figure is labelled by its own.
        // A space between the spans (Dec 16, 2026) so the h3's text reads "Fear & Greed Perps ETH/BTC", not one run
        // together word; it is never drawn (collapsed at a line's start and end, and dropped in the phones' flex row)
        title={SNT_VIEWS.flatMap((v, i) => [
          i > 0 ? " " : null,
          <span key={v.id} className="snt-t" data-v={v.id} id={`${PANEL_ID}-t-${v.id}`}>
            {v.label}
          </span>,
        ])}
        source="sentiment"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={ALL_DOWN}
        className="c-chart full snt"
      >
        <SntTabs views={SNT_VIEWS} />
        <div className="snt-vs">
          <figure className="c-body snt-v" data-v="fng" aria-labelledby={`${PANEL_ID}-t-fng`}>
            {f && tiles ? (
              <>
                <p className="p-meta snt-src">
                  {b ? (
                    // one flex item (.p-meta is a flex row; its spans keep their spaces): "BTC price" gives way on phones
                    <span>
                      alternative.me ·<span className="snt-wl">{" BTC price"}</span>
                      {" Hyperliquid"}
                    </span>
                  ) : (
                    "alternative.me"
                  )}
                </p>
                <SentimentChart
                  pack={packDays(days)}
                  partial={partial}
                  btcAsOf={daysAt}
                  btc={joined.length > 0}
                  tiles={tiles}
                  title="Fear & Greed and the BTC price"
                  cycle={cycle}
                  renderedAt={renderedAt}
                />
              </>
            ) : (
              <Down text={FNG_DOWN} />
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

import { marketCoins, type MarketCoin } from "@/lib/hub/market";
import type { MarksData, SourceResult } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import { MarketHeatmapBody } from "./charts/Heatmap";
import MacroTable from "./charts/MacroTable";
import LiveClock from "./LiveClock";

const DOWN = "Unavailable. Hyperliquid's perp marks could not be read, so no perps are shown.";

/**
 * Props travel twice (HTML and RSC): USD amounts to the cent and prices to 8 significant digits, so the only rounding a
 * visitor sees is the display's own (whole dollars first made $88,649.54 read "88.7K"). The change goes as computed:
 * 6 digits made KAS -2.62499% read -2.63%. The mark 24 hours ago goes as read (Hyperliquid writes at most 6
 * significant digits): the browser measures the live mid's 24H change from it (lib/hub/live.ts).
 */
function compactCoin(c: MarketCoin): MarketCoin {
  const cents = (x: number) => Number(x.toFixed(2));
  return { coin: c.coin, price: Number(c.price.toPrecision(8)), ch24h: c.ch24h, prev: c.prev, vol: cents(c.vol), oi: cents(c.oi) };
}

/**
 * Crypto heatmap (Market sentiment, full width, the page's first panel since Dec 17, 2026): every perp listed on Hyperliquid's main market
 * with 24H volume (lib/hub/market.ts), from the hub's one marks read (hub-marks-v5, the page's getMarks(), read every
 * 10 minutes since Dec 15, 2026); between the page's refreshes the browser moves each tile's price, 24H change and
 * colour with Hyperliquid's live mids (lib/hub/live.ts liveMarketCoins), while its area and place wait for the next refresh. Primary and only source: Hyperliquid, named in the header
 * (the name only, never its logo). The tiles, the size toggle, the figure, How to read this and the table are the
 * client body's (charts/Heatmap.tsx). The Bubbles view alone shows CoinGecko's largest coins by market cap instead
 * (Dec 17, 2026), read by the browser when it is shown (coinStore.ts); the field's legend names CoinGecko and its time,
 * while this source line, the stat tiles, the lists and the section's Updated stamp stay Hyperliquid's perps.
 * The macro calendar (MacroTable, its own sources linked in its head) is under the figure, beside the Gainers and Losers
 * lists where the panel is wide enough and under them where it is not (Jesus, Dec 21, 2026: "put us macro under the
 * crypto bubbles"); until then it was under Trending subnets.
 */
export default function MarketHeatmap({ marks, renderedAt }: { marks: SourceResult<MarksData>; renderedAt: number }) {
  const m = marks.ok ? marks : null;
  const coins = m ? marketCoins(m.data.coins) : [];
  return (
    <ChartPanel
      id="crypto-heatmap"
      title="Crypto heatmap"
      source="marks"
      asOf={m && coins.length ? m.asOf : null}
      renderedAt={renderedAt}
      unavailableText={DOWN}
      width="full"
      className="hm hm-mkt"
    >
      {m && coins.length ? (
        <>
          {/* the source next to the data, at the newest read's time, the live mids' once they are newer (the section's
              Updated stamp shows the same time since Dec 17, 2026) */}
          <p className="p-meta hm-src">
            Hyperliquid perps, <LiveClock source="marks" at={m.asOf} />
          </p>
          <MarketHeatmapBody coins={coins.map(compactCoin)} listed={m.data.listed} asOf={m.asOf} title="Crypto heatmap" macro={<MacroTable renderedAt={renderedAt} />} />
        </>
      ) : (
        <div className="hm-empty" aria-hidden="true" />
      )}
    </ChartPanel>
  );
}

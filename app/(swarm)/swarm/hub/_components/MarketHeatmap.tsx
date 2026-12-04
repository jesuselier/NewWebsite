import { utcClock } from "@/lib/hub/format";
import { marketCoins, type MarketCoin } from "@/lib/hub/market";
import type { MarksData, SourceResult } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import { MarketHeatmapBody } from "./charts/Heatmap";

const DOWN = "Unavailable. Hyperliquid's perp marks could not be read, so no perps are shown.";

/**
 * Props travel twice (HTML and RSC): USD amounts to the cent and prices to 8 significant digits, so the only rounding a
 * visitor sees is the display's own (whole dollars first made $88,649.54 read "88.7K"). The change goes as computed:
 * 6 digits made KAS -2.62499% read -2.63%.
 */
function compactCoin(c: MarketCoin): MarketCoin {
  const cents = (x: number) => Number(x.toFixed(2));
  return { coin: c.coin, price: Number(c.price.toPrecision(8)), ch24h: c.ch24h, vol: cents(c.vol), oi: cents(c.oi) };
}

/**
 * Crypto heatmap (Market sentiment, full width, after Fear & Greed): every perp listed on Hyperliquid's main market
 * with 24H volume (lib/hub/market.ts), from the hub's one marks read (hub-marks-v3, the page's getMarks(), read every
 * minute), so the panel follows the marks' freshness bands. Primary and only source: Hyperliquid, named in the header
 * (the name only, never its logo). The tiles, the size toggle, the figure, How to read this and the table are the
 * client body's (charts/Heatmap.tsx).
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
          {/* the source next to the data, at the marks read's own time (the section's Updated stamp is Fear & Greed's) */}
          <p className="p-meta hm-src">Hyperliquid perps, {utcClock(m.asOf)}</p>
          <MarketHeatmapBody coins={coins.map(compactCoin)} listed={m.data.listed} asOf={m.asOf} title="Crypto heatmap" />
        </>
      ) : (
        <div className="hm-empty" aria-hidden="true" />
      )}
    </ChartPanel>
  );
}

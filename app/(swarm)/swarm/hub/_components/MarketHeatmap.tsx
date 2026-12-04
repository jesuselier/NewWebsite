import { utcClock } from "@/lib/hub/format";
import type { MarketCoin } from "@/lib/hub/market";
import { getMarket } from "@/lib/hub/sources-market";
import ChartPanel from "./charts/ChartPanel";
import { MarketHeatmapBody } from "./charts/Heatmap";
import { WAIT_MS, capped } from "./capped";

const DOWN = "Unavailable. CoinPaprika did not answer, so no coins are shown.";

/** Props travel twice (HTML and RSC): USD amounts to whole dollars, prices and changes to 8 and 6 significant digits. */
function compactCoin(c: MarketCoin): MarketCoin {
  const p = (x: number | null, d: number) => (x === null ? null : Number(x.toPrecision(d)));
  return { ...c, price: Number(c.price.toPrecision(8)), vol: Math.round(c.vol), cap: Math.round(c.cap), ch1h: p(c.ch1h, 6), ch24h: p(c.ch24h, 6), ch7d: p(c.ch7d, 6) };
}

/**
 * Crypto heatmap (Market sentiment, full width, after Fear & Greed): CoinPaprika's 100 largest coins by market cap
 * without stablecoins and wrapped, staked or bridged copies (lib/hub/market.ts, loaded by lib/hub/sources-market.ts,
 * cached 5 minutes). Primary and only source: CoinPaprika, named in the header. The tiles, the size toggle, the figure,
 * How to read this and the table are the client body's (charts/Heatmap.tsx).
 */
export default async function MarketHeatmap({ renderedAt }: { renderedAt: number }) {
  // at most WAIT_MS on top of the page's own sources; a cold read that runs longer finishes after this render
  const market = await capped(getMarket(), WAIT_MS);
  const m = market && market.ok ? market : null;
  return (
    <ChartPanel
      id="crypto-heatmap"
      title="Crypto heatmap"
      source="market"
      asOf={m ? m.asOf : null}
      renderedAt={renderedAt}
      unavailableText={DOWN}
      width="full"
      className="hm hm-mkt"
    >
      {m && m.data.coins.length ? (
        <>
          {/* CoinPaprika's API terms ask every plan to show this credit next to the data; the time is the data's own
              (the section's Updated stamp is Fear & Greed's) */}
          <p className="p-meta hm-src">Powered by CoinPaprika, {utcClock(m.asOf)}</p>
          <MarketHeatmapBody
            coins={m.data.coins.map(compactCoin)}
            left={{
              stable: m.data.excluded.filter((e) => e.why === "stable").map((e) => e.sym),
              copy: m.data.excluded.filter((e) => e.why === "copy").map((e) => e.sym),
            }}
            asOf={m.asOf}
            title="Crypto heatmap"
          />
        </>
      ) : (
        <div className="hm-empty" aria-hidden="true" />
      )}
    </ChartPanel>
  );
}

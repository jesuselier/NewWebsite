import { marketCoins } from "@/lib/hub/market";
import type { MarksData, SourceResult } from "@/lib/hub/types";
import MarketHeatmap from "./MarketHeatmap";
import Section from "./Section";

/**
 * The wider crypto market, near the page's end since Dec 28, 2026 (Jesus: "U can also throw that near the bottom"): the
 * Crypto heatmap with US macro under it (MarketHeatmap.tsx, Hyperliquid's marks, its own state). Trending subnets, which
 * stood under it, is with the subnets (TrendingPanel.tsx).
 */
export default function SentimentSection({ marks, renderedAt }: { marks: SourceResult<MarksData>; renderedAt: number }) {
  const at = marks.ok && marketCoins(marks.data.coins).length ? marks.asOf : null;
  return (
    <Section id="sentiment" part="market" title="Crypto market" updated={at} live="marks">
      <MarketHeatmap marks={marks} renderedAt={renderedAt} />
    </Section>
  );
}

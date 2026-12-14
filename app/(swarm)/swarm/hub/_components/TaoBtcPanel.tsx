import { taoBtcAge, taoBtcSeries } from "@/lib/hub/charts/taoBtc";
import type { BtcDaily } from "@/lib/hub/fng";
import type { PairNow } from "@/lib/hub/live";
import { shownPx } from "@/lib/hub/market";
import type { MarksData, SourceResult, TaoCandles } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import TaoBtc from "./charts/TaoBtc";

const DOWN = "Unavailable. Hyperliquid did not answer, so no TAO/BTC ratio is shown.";

/**
 * TAO vs BTC (PLAN 3.2, Dec 14, 2026), from the TAO price panel's own daily candles (hub-hl-tao-1d-v1), the Bitcoin
 * sentiment panel's BTC daily closes (hub-hl-btc-1d-v3) and the marks' TAO and BTC mids for now: three reads the page
 * already makes, no new request. The completed UTC days both have go to the browser as two close columns
 * (lib/hub/charts/taoBtc.ts taoBtcSeries); the tiles, the chart, the table and How to read this are the client part
 * (charts/TaoBtc.tsx), which follows Hyperliquid's live mids.
 */
export default function TaoBtcPanel({
  tao,
  btc,
  marks,
  renderedAt,
}: {
  tao: SourceResult<TaoCandles>;
  btc: SourceResult<BtcDaily>;
  marks: SourceResult<MarksData>;
  renderedAt: number;
}) {
  const series = tao.ok && btc.ok ? taoBtcSeries(tao.data.candles, tao.asOf, btc.data.days, btc.asOf) : null;
  const t = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  const b = marks.ok ? marks.data.coins.find((c) => c.coin === "BTC") : undefined;
  // the mids, the prices the live mids keep current (shownPx), with each one's mark 24 hours ago for the 24H chip
  const now: PairNow | null =
    t && b && marks.ok && shownPx(t) > 0 && shownPx(b) > 0
      ? { tao: shownPx(t), btc: shownPx(b), at: marks.asOf, taoPrev: t.prevDayPx > 0 ? t.prevDayPx : null, btcPrev: b.prevDayPx > 0 ? b.prevDayPx : null }
      : null;
  // the age note follows the read that turns clearly old first, TAO's candles or BTC's closes, each at its own source's
  // age, with that read's own time (taoBtcAge)
  const age = series && tao.ok && btc.ok ? taoBtcAge(tao.asOf, btc.asOf) : null;
  return (
    <ChartPanel
      id="taobtc"
      title="TAO vs BTC"
      source={age ? age.source : "tao"}
      asOf={age ? age.asOf : null}
      renderedAt={renderedAt}
      unavailableText={DOWN}
      width="full"
      className="tb-p"
    >
      {series ? <TaoBtc series={series} now={now} title="TAO vs BTC" /> : <div className="bt-empty" aria-hidden="true" style={{ minHeight: "470px" }} />}
    </ChartPanel>
  );
}

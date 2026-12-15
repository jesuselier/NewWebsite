import { TAO_PERP } from "@/lib/hub/hyperliquid";
import { FUNDING_UNIT, WINDOW_HOURS, fundingSeries, perpAge, perpHow, perpNow, perpTiles, whaleNet, windowMean } from "@/lib/hub/charts/funding";
import type { FundingData, MarksData, SourceResult, WhalesData } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import TaoPerp from "./charts/TaoPerp";

const DOWN = "Unavailable. Hyperliquid did not answer, so no TAO perp figures are shown.";

/** The TAO perp panel's own reads besides the marks: the whale read and TAO's hourly funding history. */
export type PerpSources = { whales: SourceResult<WhalesData>; funding: SourceResult<FundingData> };

/**
 * TAO perp (PLAN 3.3, Dec 14, 2026): Hyperliquid's TAO perpetual. Funding now, open interest and volume from the marks
 * the page already reads every minute (hub-marks-v4: the TAO row and its small taoPerp context); the 7D, 30D and 90D
 * funding and the chart from TAO's hourly funding history (hub-hl-tao-funding-v1, read hourly); the whales' net from
 * the whale read (hub-whales-v6, TAO's row) behind the concentration guard (lib/hub/charts/funding.ts whaleNet). Every
 * number is the server's: the live mids move no figure here, so the age note follows the server's reads (liveAge
 * false), whichever turns old first. The browser gets the tiles and How to read this as text, the last 168 hourly rates
 * and 90 daily means (about 4 KB), never a whale's own notional.
 */
export default function TaoPerpPanel({ marks, perp, renderedAt }: { marks: SourceResult<MarksData>; perp: PerpSources; renderedAt: number }) {
  const row = marks.ok ? marks.data.coins.find((c) => c.coin === TAO_PERP) : undefined;
  const now = marks.ok ? perpNow(row, marks.data.taoPerp, marks.asOf) : null;
  const rows = perp.funding.ok ? perp.funding.data.rows : [];
  // the hourly read's time: its UTC day is the one that reads "so far" while it has fewer than 24 hours paid
  const series = perp.funding.ok ? fundingSeries(rows, perp.funding.asOf) : null;
  const means = rows.length ? { m7: windowMean(rows, WINDOW_HOURS["7D"]), m30: windowMean(rows, WINDOW_HOURS["30D"]), m90: windowMean(rows, WINDOW_HOURS["90D"]) } : null;
  const w = perp.whales.ok
    ? whaleNet(
        perp.whales.data.byCoin.find((c) => c.coin === TAO_PERP),
        (perp.whales.data.largest ?? []).find((c) => c.coin === TAO_PERP),
      )
    : null;
  const tiles = perpTiles(now, means ? means.m7 : null, means ? means.m30 : null, w);
  const how = perpHow(now, means, w, perp.whales.ok ? perp.whales.data.accountsAnswered : null);
  // the panel stands on the marks or the funding history (the whale read alone shows nothing): Unavailable without both
  const age =
    now || series
      ? perpAge({ marks: now && marks.ok ? marks.asOf : null, funding: series && perp.funding.ok ? perp.funding.asOf : null, whales: perp.whales.ok ? perp.whales.asOf : null })
      : null;
  return (
    <ChartPanel
      id="taoperp"
      title="TAO perp"
      source={age ? age.source : "marks"}
      asOf={age ? age.asOf : null}
      renderedAt={renderedAt}
      unavailableText={DOWN}
      liveAge={false}
      width="full"
      className="tp-p"
    >
      {age ? <TaoPerp tiles={tiles} how={how} series={series} title={FUNDING_UNIT} /> : <div className="bt-empty" aria-hidden="true" style={{ minHeight: "420px" }} />}
    </ChartPanel>
  );
}

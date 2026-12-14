import { DAY_MS } from "@/lib/hub/candles";
import { recordClose, type PriceAt } from "@/lib/hub/cycle";
import { fngTiles, joinDays, packDays, type BtcDaily, type FngData } from "@/lib/hub/fng";
import { shownPx } from "@/lib/hub/market";
import type { MarksData, SourceResult } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import SentimentChart from "./charts/SentimentChart";
import MarketHeatmap from "./MarketHeatmap";
import Section from "./Section";

const FNG_DOWN = "Unavailable. alternative.me did not answer, so no readings are shown.";

/**
 * Market sentiment, the hub's first section: two full-width panels, Fear & Greed (the Bitcoin sentiment tracker, with
 * the BTC cycle tiles and the macro calendar under its chart), then the Crypto heatmap (MarketHeatmap.tsx, Hyperliquid's
 * marks, its own state). Fear & Greed's primary source: alternative.me's Fear & Greed readings (the tiles, the panel's
 * state); the BTC daily closes are its plot and the cycle tiles' record close and month open, the marks' BTC mid their
 * "now". The panel's time is the older of the two reads, so either one falling behind gives the panel its age note.
 * Without the closes the tiles still show and the plot is an empty frame. The source names sit in the header
 * (alternative.me's terms ask for attribution next to the data); every definition is in the info disclosure and the
 * footer's Sources and method.
 */
export default function SentimentSection({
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
  const f = fng.ok ? fng.data : null;
  const b = btc.ok ? btc.data : null;
  const asOf = fng.ok ? (btc.ok ? Math.min(fng.asOf, btc.asOf) : fng.asOf) : null;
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
  return (
    <Section id="sentiment" title="Market sentiment" updated={asOf}>
      <ChartPanel
        id="sentiment-btc"
        title="Fear & Greed"
        source="sentiment"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={FNG_DOWN}
        width="full"
        className="snt"
      >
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
              pack={packDays(joined)}
              partial={partial}
              btcAsOf={btc.ok ? btc.asOf : 0}
              btc={joined.length > 0}
              tiles={tiles}
              title="Fear & Greed and the BTC price"
              cycle={cycle}
              renderedAt={renderedAt}
            />
          </>
        ) : (
          <div className="snt-empty" aria-hidden="true" />
        )}
      </ChartPanel>
      <MarketHeatmap marks={marks} renderedAt={renderedAt} />
    </Section>
  );
}

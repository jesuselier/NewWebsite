import { supplyUsd, supplyView, taoCloses } from "@/lib/hub/charts/supply";
import type { BtNet } from "@/lib/hub/supply";
import { EARLY_D0, EARLY_TAO } from "@/lib/hub/taoEarly";
import type { BittensorData, SourceResult, TaoCandles } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import SupplyChart from "./charts/SupplyLive";
import type { TaoUsd } from "./SubnetDetail";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";

/**
 * Supply and halving (Dec 14, 2026, PLAN 3.4, addendum "From P2"; τ or $ since Dec 15, 2026), primary `bittensor` (the
 * 5-minute snapshot: TAO issued, the runtime's block emission, the block's time), secondary `btnet` (the archive's day
 * blocks: Net issued 30D, and a monthly point newer than the seed; without them, on a cold cache, the line is the
 * committed seed's and Net issued 30D is left out, never n/a). The dollar view values the minted TAO at each day's
 * close: the early seed's (MEXC, lib/hub/taoEarly.ts) and Hyperliquid's TAO daily candles (`tao`); without the
 * candles the $ button is disabled. Five tiles at most, the Market cap at the page's TAO price and then the live TAO
 * mid (charts/SupplyLive.tsx, which holds the τ or $ switch, so the tiles, key, How and table are rendered there).
 */
export default function SupplyPanel({
  d,
  asOf,
  btnet,
  tao,
  taoUsd,
  renderedAt,
}: {
  d: BittensorData | null;
  asOf: number | null;
  btnet: SourceResult<BtNet>;
  /** Hyperliquid's TAO daily candles (hub-hl-tao-1d-v1), for the dollar view's closes from Feb 19, 2024. */
  tao: SourceResult<TaoCandles>;
  /** The section's one TAO price (BittensorSection taoUsd), or null without one. */
  taoUsd: TaoUsd | null;
  renderedAt: number;
}) {
  const st = d && d.staking ? d.staking : null;
  const view = d && st && asOf !== null ? supplyView(btnet.ok ? btnet.data : null, { block: d.network.block, ts: asOf, issuedTao: st.issuedTao }, d.network.blockEmissionTao) : null;
  // the closes reach back to genesis only with the candles: the early seed ends the day before Hyperliquid's first
  const usd = view && tao.ok ? supplyUsd(view, taoCloses({ d0: EARLY_D0, closes: EARLY_TAO }, tao.data.candles)) : null;
  return (
    <ChartPanel
      id="supply"
      title="Supply and halving"
      source="bittensor"
      liveAge={false}
      asOf={view ? asOf : null}
      renderedAt={renderedAt}
      unavailableText={BT_DOWN}
      width="full"
      className="bt-supply"
    >
      {view ? (
        <SupplyChart view={view} usd={usd} taoUsd={taoUsd} title="Supply and halving" />
      ) : (
        <div className="bt-empty" aria-hidden="true" style={{ minHeight: "300px" }} />
      )}
    </ChartPanel>
  );
}

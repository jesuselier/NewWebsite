import { supplyUsd, supplyView, taoCloses } from "@/lib/hub/charts/supply";
import type { SubnetRecent } from "@/lib/hub/bittensorRecent";
import { pointOfRows, pointOfSnapshot, poolBurnView, type PoolBurnView } from "@/lib/hub/poolBurn";
import { POOL_TAX_START_META, POOL_TAX_START_POOLS } from "@/lib/hub/poolTaxStart";
import { lastGood } from "@/lib/hub/sources";
import { getSubnetRecent } from "@/lib/hub/sources-subnets";
import type { BtNet } from "@/lib/hub/supply";
import { EARLY_D0, EARLY_TAO } from "@/lib/hub/taoEarly";
import type { BittensorData, SourceResult, TaoCandles } from "@/lib/hub/types";
import { WAIT_MS, capped } from "./capped";
import ChartPanel from "./charts/ChartPanel";
import SupplyChart from "./charts/SupplyLive";
import type { TaoUsd } from "./SubnetDetail";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";

/**
 * Runtime 508's pool tax burn (Dec 17, 2026, lib/hub/poolBurn.ts): since its start, from the committed pools at its
 * start (lib/hub/poolTaxStart.ts), the day blocks this render has (`net`) and the snapshot's pools; over 1D, the stake
 * flow's own 1D window (`recent`, the same cached read Stake flow awaits: React's cache makes it one read a render),
 * whose rate, read at both its ends, checks the rate table. No read of its own. Null without the snapshot, or when the
 * tax never burned before its head.
 */
function burnOf(d: BittensorData, ts: number, net: BtNet | null, recent: SubnetRecent | null): PoolBurnView | null {
  const flows = recent ? recent.flows : null;
  const sums = flows && flows.from && flows.sums ? flows.sums.d1 : null;
  // the window's burn and its tax as read (its rate checks POOL_TAX_RATES: poolBurnView)
  const d1 = flows && flows.from && sums ? { from: flows.from.block, to: flows.head, burn: sums.burn, tax: sums.tax } : null;
  const start = pointOfRows(POOL_TAX_START_META.block, POOL_TAX_START_META.ts, POOL_TAX_START_POOLS);
  const head = pointOfSnapshot(d.network.block, ts, d.subnets);
  return poolBurnView(start, net ? net.days : [], head, d1, d.network.blockEmissionTao);
}

/**
 * Supply and halving (Dec 14, 2026, PLAN 3.4, addendum "From P2"; τ or $ since Dec 15, 2026), primary `bittensor` (the
 * 5-minute snapshot: TAO issued, the runtime's block emission, the block's time), secondary `btnet` (the archive's day
 * blocks: Net issued 30D, and a monthly point newer than the seed; without them, on a cold cache, the line is the
 * committed seed's and Net issued 30D is left out, never n/a). The dollar view values the minted TAO at each day's
 * close: the early seed's (MEXC, lib/hub/taoEarly.ts) and Hyperliquid's TAO daily candles (`tao`); without the
 * candles the $ button is disabled. Five tiles at most, the Market cap at the page's TAO price and then the live TAO
 * mid (charts/SupplyLive.tsx, which holds the τ or $ switch, so the tiles, key, How and table are rendered there).
 * Since Dec 17, 2026 the key carries runtime 508's pool tax burn (burnOf: 1D, since its start, its share of the TAO
 * minted, the rate), a line of the key because the panel already holds five tiles.
 */
export default async function SupplyPanel({
  d,
  asOf,
  btnet,
  tao,
  taoUsd,
  renderedAt,
  burnsHref,
}: {
  d: BittensorData | null;
  asOf: number | null;
  btnet: SourceResult<BtNet>;
  /** Hyperliquid's TAO daily candles (hub-hl-tao-1d-v1), for the dollar view's closes from Feb 19, 2024. */
  tao: SourceResult<TaoCandles>;
  /** The section's one TAO price (BittensorSection taoUsd), or null without one. */
  taoUsd: TaoUsd | null;
  renderedAt: number;
  /** The burns page (lib/hub/links.ts hubLinks burns): the key's "Burn tracker" link. */
  burnsHref: string;
}) {
  const st = d && d.staking ? d.staking : null;
  const net = btnet.ok ? btnet.data : null;
  const recent = d && st && asOf !== null ? await capped(getSubnetRecent(), WAIT_MS).then((r) => r ?? lastGood<SubnetRecent>("bt-recent")) : null;
  const burn = d && st && asOf !== null ? burnOf(d, asOf, net, recent && recent.ok ? recent.data : null) : null;
  const view = d && st && asOf !== null ? supplyView(net, { block: d.network.block, ts: asOf, issuedTao: st.issuedTao }, d.network.blockEmissionTao, burn) : null;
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
        <SupplyChart view={view} usd={usd} taoUsd={taoUsd} title="Supply and halving" burnsHref={burnsHref} />
      ) : (
        <div className="bt-empty" aria-hidden="true" style={{ minHeight: "300px" }} />
      )}
    </ChartPanel>
  );
}

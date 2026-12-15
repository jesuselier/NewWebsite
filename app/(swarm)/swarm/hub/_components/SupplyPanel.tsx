import { SUPPLY_KEYS, supplyAnswer, supplyHow, supplyTable, supplyTiles, supplyView } from "@/lib/hub/charts/supply";
import type { BtNet } from "@/lib/hub/supply";
import type { BittensorData, SourceResult } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import HowTo from "./charts/HowTo";
import Legend from "./charts/Legend";
import { SupplyFigure, SupplyTiles } from "./charts/SupplyLive";
import TableView from "./charts/TableView";
import type { TaoUsd } from "./SubnetDetail";

const BT_DOWN = "Unavailable. The Bittensor chain did not answer, so no numbers are shown.";

/**
 * Supply and halving (Dec 14, 2026, PLAN 3.4, addendum "From P2"), primary `bittensor` (the 5-minute snapshot: TAO
 * issued, the runtime's block emission, the block's time), secondary `btnet` (the archive's day blocks: the monthly
 * points of the line, Net issued 30D, the steps in How to read this; without them, on a cold cache, the line is the
 * snapshot's point on the time axis from Sep 2023 and Net issued 30D is left out, the How lines saying how many are
 * in). Five tiles at most (lib/hub/charts/supply.ts), the Market cap at the page's TAO price and then the live TAO mid
 * (charts/SupplyLive.tsx). The snapshot's numbers only otherwise: the live prices do not move the panel's age.
 */
export default function SupplyPanel({
  d,
  asOf,
  btnet,
  taoUsd,
  renderedAt,
}: {
  d: BittensorData | null;
  asOf: number | null;
  btnet: SourceResult<BtNet>;
  /** The section's one TAO price (BittensorSection taoUsd), or null without one. */
  taoUsd: TaoUsd | null;
  renderedAt: number;
}) {
  const st = d && d.staking ? d.staking : null;
  const view = d && st && asOf !== null ? supplyView(btnet.ok ? btnet.data : null, { block: d.network.block, ts: asOf, issuedTao: st.issuedTao }, d.network.blockEmissionTao) : null;
  const table = view ? supplyTable(view) : null;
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
      tiles={view ? <SupplyTiles tiles={supplyTiles(view)} issuedTao={view.now.issuedTao} taoUsd={taoUsd} /> : undefined}
      legend={
        view ? (
          <Legend
            label="Key"
            items={[
              { label: SUPPLY_KEYS.line, key: "price", shape: "line" },
              { label: SUPPLY_KEYS.ref, key: "ref", shape: "line" },
            ]}
          />
        ) : undefined
      }
      table={table ? <TableView caption={table.caption} columns={table.columns} rows={table.rows} /> : undefined}
      how={view ? <HowTo items={supplyHow(view)} /> : undefined}
    >
      {view ? (
        <SupplyFigure line={view.line} title="Supply and halving" summary={supplyAnswer(view)} />
      ) : (
        <div className="bt-empty" aria-hidden="true" style={{ minHeight: "300px" }} />
      )}
    </ChartPanel>
  );
}

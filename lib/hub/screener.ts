// The hub's row type of a subnet and two cell formatters, shared by the server (screenerData.ts builds the rows) and the
// browser (charts/Heatmap.tsx, SubnetDetail.tsx). The columns, the sort and the change cells are in
// lib/hub/bittensorScreener.ts. Pure: safe in the client bundle.
import { sharePct } from "./format.ts";
import type { HistoryChange } from "./btHistory";
import type { SubnetRow } from "./types";

/**
 * What the screener needs of a subnet (the EMA price and registration block stay on the server), plus the archive
 * history's columns (BUILD-SPEC 7.9): 7D and 30D (a fraction, "new" when the subnet registered after the anchor, null
 * for n/a) and the anchor prices they are measured from. Rows without them (no history) leave them out.
 */
export type ScreenerRow = Omit<SubnetRow, "emaTao" | "registeredAt"> & {
  ch7?: HistoryChange;
  ch30?: HistoryChange;
  /** The anchor prices 7D and 30D are measured from (lib/hub/btHistory.ts SubnetSeries ref7, ref30). */
  ref7?: number | null;
  ref30?: number | null;
};

/** A price in TAO at one precision down the column: 4 decimals from 0.001 up, else 2 significant figures. */
export function priceTau(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  if (x >= 0.001 || x === 0) return x.toFixed(4);
  return Number(x.toPrecision(2)).toString();
}

/**
 * The emission cell: "0% off" (switched off: it gets none), "not started", "0%" (on, but exactly none), else the share
 * ("<0.01%" when tiny). Both empty cases start with 0%, so the column reads one way.
 */
export function emissionCell(r: Pick<ScreenerRow, "emissionOn" | "started" | "emissionShare">): string {
  if (!r.emissionOn) return "0% off";
  if (!r.started) return "not started";
  if (r.emissionShare === 0) return "0%";
  return sharePct(r.emissionShare);
}

/**
 * The Root Prop cell: the share, or "" (left blank) for a subnet not started or switched off whose RootProp is not read
 * (subnetFlows.ts reads it only for a subnet the chain emits to; a stored value of one not started is stale): final
 * review fixes, Dec 15, 2026, those rows read n/a, the section's only n/a. n/a only for a subnet the chain emits to
 * whose value is missing.
 */
export function rootPropCell(r: { emissionOn: boolean; started: boolean; rootProp: number | null }): string {
  if (r.rootProp === null && !(r.emissionOn && r.started)) return "";
  return sharePct(r.rootProp);
}

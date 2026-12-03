// The subnet screener's columns and sort order. Used by the server (first render) and the browser (sorting), so both
// order rows the same way; no locale-dependent comparisons. Pure: safe in the client bundle.
import { sharePct } from "./format.ts";
import type { HistoryChange, Spark } from "./btHistory";
import type { SubnetRow } from "./types";

/**
 * What the screener needs of a subnet (the EMA price and registration block stay on the server), plus the archive
 * history's columns (BUILD-SPEC 7.9): 7D and 30D (a fraction, "new" when the subnet registered after the anchor, null
 * for n/a) and the 30-day line as two precomputed path strings. Rows without them (no history) leave them out.
 */
export type ScreenerRow = Omit<SubnetRow, "emaTao" | "registeredAt"> & { ch7?: HistoryChange; ch30?: HistoryChange; spark?: Spark | null };

export type SortKey = "netuid" | "name" | "priceTao" | "marketCapTao" | "poolTao" | "emissionShare" | "ch7" | "ch30";
export type SortDir = "asc" | "desc";
export type Sort = { key: SortKey; dir: SortDir };

/** Column order: market cap (the default sort) right after the name and 30D after it, so both are on screen on phones
 * without scrolling; 7D and the 30-day line (SPARK_AFTER, "Trend") next to 30D. One-line headers, τ for TAO. The flags
 * (deregistration line, thin pool, protection) are chips after the name. */
export const COLUMNS: { key: SortKey; label: string; first: SortDir; numeric: boolean }[] = [
  { key: "netuid", label: "SN", first: "asc", numeric: true },
  { key: "name", label: "Name", first: "asc", numeric: false },
  { key: "marketCapTao", label: "Mcap τ", first: "desc", numeric: true },
  { key: "ch30", label: "30D", first: "desc", numeric: true },
  { key: "ch7", label: "7D", first: "desc", numeric: true },
  { key: "priceTao", label: "Price τ", first: "desc", numeric: true },
  { key: "poolTao", label: "Pool τ", first: "desc", numeric: true },
  { key: "emissionShare", label: "Emission", first: "desc", numeric: true },
];

/** The 30-day line's header (not sortable). */
export const SPARK_LABEL = "Trend";

/** The history's columns: hidden together when the archive history is unavailable or too old (BUILD-SPEC 7.9). */
export const HISTORY_KEYS: SortKey[] = ["ch30", "ch7"];
/** The 30-day line (not sortable) sits right after this column. */
export const SPARK_AFTER: SortKey = "ch7";

export const DEFAULT_SORT: Sort = { key: "marketCapTao", dir: "desc" };
/** How many subnets carry the "Dereg line" flag: the deregistration watch's ten (DEREG_WATCH in bittensor.ts; a test
 * keeps the two equal, so this client-side module does not pull in the chain transforms). */
export const DEREG_LINE = 10;
/** Rows shown before "Show all". */
export const SCREENER_FIRST = 30;

function value(r: ScreenerRow, key: SortKey): number | string | null {
  switch (key) {
    case "name":
      return r.name.toLowerCase();
    case "ch7":
    case "ch30":
      // "new" and n/a sort last, like every missing value
      return typeof r[key] === "number" ? (r[key] as number) : null;
    default:
      return r[key];
  }
}

/** A price in TAO at one precision down the column: 4 decimals from 0.001 up, else 2 significant figures. */
export function priceTau(x: number | null | undefined): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  if (x >= 0.001 || x === 0) return x.toFixed(4);
  return Number(x.toPrecision(2)).toString();
}

/** The emission cell: "off" (switched off), "not started", "0%" (exactly none), else the share ("<0.01%" when tiny). */
export function emissionCell(r: Pick<ScreenerRow, "emissionOn" | "started" | "emissionShare">): string {
  if (!r.emissionOn) return "off";
  if (!r.started) return "not started";
  if (r.emissionShare === 0) return "0%";
  return sharePct(r.emissionShare);
}

/**
 * Sorted copy: missing values (n/a) always last, ties by netuid (low first), so the order is the same on the server and
 * in every browser.
 */
export function sortRows<T extends ScreenerRow>(rows: T[], key: SortKey, dir: SortDir): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((r) => ({ r, v: value(r, key) }))
    .sort((a, b) => {
      const an = a.v === null || (typeof a.v === "number" && !Number.isFinite(a.v));
      const bn = b.v === null || (typeof b.v === "number" && !Number.isFinite(b.v));
      if (an || bn) return an && bn ? a.r.netuid - b.r.netuid : an ? 1 : -1;
      if (a.v! < b.v!) return -sign;
      if (a.v! > b.v!) return sign;
      return a.r.netuid - b.r.netuid;
    })
    .map((x) => x.r);
}

/** The words for a sort direction: "High to low", "Low to high"; names "A to Z", "Z to A". */
export function dirLabel(key: SortKey, dir: SortDir): string {
  if (key === "name") return dir === "asc" ? "A to Z" : "Z to A";
  return dir === "asc" ? "Low to high" : "High to low";
}

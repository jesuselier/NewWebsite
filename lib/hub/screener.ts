// The subnet screener's columns and sort order. Used by the server (first render) and the browser (sorting), so both
// order rows the same way; no locale-dependent comparisons. Pure: type-only imports, safe in the client bundle.
import type { HistoryChange, Spark } from "./btHistory";
import type { SubnetRow } from "./types";

/**
 * What the screener needs of a subnet (the EMA price and registration block stay on the server), plus the archive
 * history's columns (BUILD-SPEC 7.9): 7D and 30D (a fraction, "new" when the subnet registered after the anchor, null
 * for n/a) and the 30-day line as two precomputed path strings. Rows without them (no history) leave them out.
 */
export type ScreenerRow = Omit<SubnetRow, "emaTao" | "registeredAt"> & { ch7?: HistoryChange; ch30?: HistoryChange; spark?: Spark | null };

export type SortKey =
  | "netuid"
  | "name"
  | "priceTao"
  | "priceUsd"
  | "marketCapTao"
  | "poolTao"
  | "emissionShare"
  | "priceVsEma"
  | "protection"
  | "flags"
  | "ch7"
  | "ch30";
export type SortDir = "asc" | "desc";
export type Sort = { key: SortKey; dir: SortDir };

/** Column order: market cap (the default sort) right after the name and 30D after it, so both are on screen on phones
 * without scrolling; 7D and the 30-day line (SPARK_AFTER) next to 30D; Flags before Protection. */
export const COLUMNS: { key: SortKey; label: string; first: SortDir; numeric: boolean }[] = [
  { key: "netuid", label: "SN", first: "asc", numeric: true },
  { key: "name", label: "Name", first: "asc", numeric: false },
  { key: "marketCapTao", label: "Market cap TAO", first: "desc", numeric: true },
  { key: "ch30", label: "30D", first: "desc", numeric: true },
  { key: "ch7", label: "7D", first: "desc", numeric: true },
  { key: "priceTao", label: "Price TAO", first: "desc", numeric: true },
  { key: "priceUsd", label: "Price USD", first: "desc", numeric: true },
  { key: "poolTao", label: "Pool TAO", first: "desc", numeric: true },
  { key: "emissionShare", label: "Emission", first: "desc", numeric: true },
  { key: "priceVsEma", label: "vs EMA", first: "desc", numeric: true },
  { key: "flags", label: "Flags", first: "desc", numeric: false },
  { key: "protection", label: "Protection", first: "desc", numeric: false },
];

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

/**
 * Risk flags as one number, so "Flags" sorts the riskiest first: on the deregistration line (number 1 highest), then a
 * thin pool, emission switched off, not started.
 */
export function riskScore(r: ScreenerRow): number {
  let s = 0;
  if (r.deregRank !== null && r.deregRank <= DEREG_LINE) s += 100 - r.deregRank;
  if (r.thinPool) s += 10;
  if (!r.emissionOn) s += 5;
  if (!r.started) s += 1;
  return s;
}

function value(r: ScreenerRow, key: SortKey, taoUsd: number | null): number | string | null {
  switch (key) {
    case "netuid":
      return r.netuid;
    case "name":
      return r.name.toLowerCase();
    case "priceUsd":
      return taoUsd && r.priceTao !== null ? r.priceTao * taoUsd : null;
    case "protection":
      return r.protectedDaysLeft ?? -1;
    case "flags":
      return riskScore(r);
    case "ch7":
    case "ch30":
      // "new" and n/a sort last, like every missing value
      return typeof r[key] === "number" ? (r[key] as number) : null;
    default:
      return r[key];
  }
}

/**
 * Sorted copy: missing values (n/a) always last, ties by netuid (low first), so the order is the same on the server and
 * in every browser.
 */
export function sortRows<T extends ScreenerRow>(rows: T[], key: SortKey, dir: SortDir, taoUsd: number | null): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((r) => ({ r, v: value(r, key, taoUsd) }))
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

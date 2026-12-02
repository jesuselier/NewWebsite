// The subnet screener's columns and sort order. Used by the server (first render) and the browser (sorting), so both
// order rows the same way; no locale-dependent comparisons. Pure: type-only imports, safe in the client bundle.
import type { SubnetRow } from "./types";

/** What the screener needs of a subnet (the EMA price and registration block stay on the server). */
export type ScreenerRow = Omit<SubnetRow, "emaTao" | "registeredAt">;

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
  | "flags";
export type SortDir = "asc" | "desc";
export type Sort = { key: SortKey; dir: SortDir };

/** Column order: market cap (the default sort) right after the name, so it is on screen on phones without scrolling;
 * Flags before Protection, so the risk chips are whole on 1280 to 1440px laptops, where only the last column is cut. */
export const COLUMNS: { key: SortKey; label: string; first: SortDir; numeric: boolean }[] = [
  { key: "netuid", label: "SN", first: "asc", numeric: true },
  { key: "name", label: "Name", first: "asc", numeric: false },
  { key: "marketCapTao", label: "Market cap TAO", first: "desc", numeric: true },
  { key: "priceTao", label: "Price TAO", first: "desc", numeric: true },
  { key: "priceUsd", label: "Price USD", first: "desc", numeric: true },
  { key: "poolTao", label: "Pool TAO", first: "desc", numeric: true },
  { key: "emissionShare", label: "Emission", first: "desc", numeric: true },
  { key: "priceVsEma", label: "vs EMA", first: "desc", numeric: true },
  { key: "flags", label: "Flags", first: "desc", numeric: false },
  { key: "protection", label: "Protection", first: "desc", numeric: false },
];

export const DEFAULT_SORT: Sort = { key: "marketCapTao", dir: "desc" };
/** Rows shown before "Show all". */
export const SCREENER_FIRST = 30;

/**
 * Risk flags as one number, so "Flags" sorts the riskiest first: on the deregistration line (number 1 highest), then a
 * thin pool, emission switched off, not started.
 */
export function riskScore(r: ScreenerRow): number {
  let s = 0;
  if (r.deregRank !== null && r.deregRank <= 5) s += 100 - r.deregRank;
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

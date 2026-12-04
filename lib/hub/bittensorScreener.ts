// The subnet screener (BUILD-SPEC 7.9, hub v3): one row per subnet, the columns, the sort and the cell text. Used by
// the server (the first render: app/(swarm)/swarm/hub/_components/Screener.tsx builds the rows) and the browser
// (sorting, ScreenerTable.tsx), so both order rows the same way; no locale-dependent comparisons. Pure: run-time
// imports only from the hub's pure modules, by .ts path.
//
// Columns: Cap # (rank by market cap), Subnet (logo, SN, name), Price τ, Market cap τ, then the alpha price's change in
// TAO over 1H, 4H and 1D (the archive head against the block closest in time to 1 hour, 4 hours and 1 day before it,
// lib/hub/bittensorRecent.ts), 1W and 1M (the 30-day history's 7D and 30D: the 5-minute snapshot against the blocks
// exactly 50,400 and 216,000 before the history's head, lib/hub/btHistory.ts), and Emission share.
import { recentChanges, type SubnetRecent } from "./bittensorRecent.ts";
import { direction, signedPct } from "./format.ts";
import type { HistoryChange } from "./btHistory";
import type { Identities } from "./bittensorIdentity";
import type { SubnetRow } from "./types";

/** One screener row as the browser gets it: the chain's values exactly as read (each number is rounded once, where it
 * is printed), the six changes, and what the row's logo and detail need. */
export type ScreenerItem = {
  netuid: number;
  name: string;
  /** 1 for the largest market cap (ties by netuid); null without a market cap. */
  rank: number | null;
  priceTao: number | null;
  marketCapTao: number | null;
  emissionShare: number | null;
  emissionOn: boolean;
  started: boolean;
  h1: HistoryChange;
  h4: HistoryChange;
  d1: HistoryChange;
  w1: HistoryChange;
  m1: HistoryChange;
  /** The chain names a logo that passed the checks (the logo route then serves it; else the monogram). */
  logo: boolean;
  /** Website and GitHub from the subnet's on-chain identity, https only (checked in lib/hub/bittensorIdentity.ts). */
  web?: string;
  gh?: string;
  /** Alpha price at each point of the 30-day frame (the screener's `monthT`) in rao per alpha (whole numbers: the
   * chain's own unit, exact and about a third shorter than TAO decimals; monthPrices() turns them back into TAO);
   * null before the subnet's registration or in a gap. Absent without the history. */
  m?: (number | null)[];
};

export type ColKey = "rank" | "netuid" | "priceTao" | "marketCapTao" | "h1" | "h4" | "d1" | "w1" | "m1" | "emissionShare";
export type SortDir = "asc" | "desc";
export type ScreenerSort = { key: ColKey; dir: SortDir };
/** The changes from the 5-minute archive read (n/a together when it is missing or too old). */
export const RECENT_COLS: ColKey[] = ["h1", "h4", "d1"];
/** The changes from the 30-day history (n/a together when it is missing or too old). */
export const MONTH_COLS: ColKey[] = ["w1", "m1"];

/** Column order and one-line headers (τ for TAO); `option` is the phone sort select's wording; `first` the direction
 * a header sorts in on its first press. */
export const SCR_COLUMNS: { key: ColKey; label: string; option: string; first: SortDir }[] = [
  { key: "rank", label: "Cap #", option: "Market cap rank", first: "asc" },
  { key: "netuid", label: "Subnet", option: "Subnet number", first: "asc" },
  { key: "priceTao", label: "Price τ", option: "Price", first: "desc" },
  { key: "marketCapTao", label: "Market cap τ", option: "Market cap", first: "desc" },
  { key: "h1", label: "1H", option: "1H change", first: "desc" },
  { key: "h4", label: "4H", option: "4H change", first: "desc" },
  { key: "d1", label: "1D", option: "1D change", first: "desc" },
  { key: "w1", label: "1W", option: "1W change", first: "desc" },
  { key: "m1", label: "1M", option: "1M change", first: "desc" },
  { key: "emissionShare", label: "Emission share", option: "Emission share", first: "desc" },
];

export const SCR_DEFAULT_SORT: ScreenerSort = { key: "marketCapTao", dir: "desc" };

/**
 * The one number column a phone shows next to Subnet and Price (the table is too wide for all of them): the sorted
 * column when it is a change or emission share, else 1D. The default market cap order is already the row order, so a
 * phone's first view shows the 1D change instead of market cap; sorting by any change brings that one into view.
 */
export function phoneColumn(key: ColKey): ColKey {
  return key === "rank" || key === "netuid" || key === "priceTao" || key === "marketCapTao" ? "d1" : key;
}
/** Rows shown before "Show all". */
export const SCR_FIRST = 30;

/** What the rows are built from (all on the server): the page's snapshot rows with their 7D and 30D, each subnet's
 * registration block, the 5-minute archive read, the identities and the 30-day prices (null: that source is missing). */
export type ScreenerInput = {
  rows: (Pick<SubnetRow, "netuid" | "name" | "priceTao" | "marketCapTao" | "emissionShare" | "emissionOn" | "started"> & {
    ch7?: HistoryChange;
    ch30?: HistoryChange;
  })[];
  registeredAt: Map<number, number> | null;
  recent: SubnetRecent | null;
  ids: Identities | null;
  month: Map<number, (number | null)[]> | null;
};

/** Rank by market cap, high to low, ties by netuid; subnets without a market cap get none. */
export function ranks(rows: { netuid: number; marketCapTao: number | null }[]): Map<number, number> {
  const out = new Map<number, number>();
  rows
    .filter((r) => typeof r.marketCapTao === "number" && Number.isFinite(r.marketCapTao))
    .sort((a, b) => (b.marketCapTao as number) - (a.marketCapTao as number) || a.netuid - b.netuid)
    .forEach((r, i) => out.set(r.netuid, i + 1));
  return out;
}

/** The screener's rows, in the snapshot's order. A change is null (n/a) when its source is missing; 1H, 4H and 1D also
 * when the subnet's registration block is unknown (it decides "new"). */
export function screenerItems(input: ScreenerInput): ScreenerItem[] {
  const rank = ranks(input.rows);
  return input.rows.map((r) => {
    const reg = input.registeredAt ? input.registeredAt.get(r.netuid) : undefined;
    const short = input.recent && reg !== undefined ? recentChanges(input.recent, r.netuid, reg) : { h1: null, h4: null, d1: null };
    const id = input.ids && Object.hasOwn(input.ids, String(r.netuid)) ? input.ids[String(r.netuid)] : undefined;
    const m = input.month ? input.month.get(r.netuid) : undefined;
    const item: ScreenerItem = {
      netuid: r.netuid,
      name: r.name,
      rank: rank.get(r.netuid) ?? null,
      priceTao: r.priceTao,
      marketCapTao: r.marketCapTao,
      emissionShare: r.emissionShare,
      emissionOn: r.emissionOn,
      started: r.started,
      h1: short.h1,
      h4: short.h4,
      d1: short.d1,
      w1: r.ch7 === undefined ? null : r.ch7,
      m1: r.ch30 === undefined ? null : r.ch30,
      logo: !!(id && id.logo),
    };
    if (id && id.web) item.web = id.web;
    if (id && id.gh) item.gh = id.gh;
    if (m) item.m = m.map((p) => (p === null || !Number.isFinite(p) ? null : Math.round(p * 1e9)));
    return item;
  });
}

function value(r: ScreenerItem, key: ColKey): number | null {
  const v = r[key];
  // "new" and n/a sort last, like every missing value
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Sorted copy: missing values (n/a, "new") always last, ties by netuid (low first), the same on the server and in
 * every browser. `gone` columns (their source too old) sort as all missing. */
export function sortItems(rows: ScreenerItem[], key: ColKey, dir: SortDir, gone: ColKey[] = []): ScreenerItem[] {
  const sign = dir === "asc" ? 1 : -1;
  const off = gone.includes(key);
  return rows
    .map((r) => ({ r, v: off ? null : value(r, key) }))
    .sort((a, b) => {
      if (a.v === null || b.v === null) return a.v === null && b.v === null ? a.r.netuid - b.r.netuid : a.v === null ? 1 : -1;
      if (a.v !== b.v) return a.v < b.v ? -sign : sign;
      return a.r.netuid - b.r.netuid;
    })
    .map((x) => x.r);
}

/** A row's 30-day prices back in TAO per alpha (exactly the chain's value: a rao count over 1e9). */
export function monthPrices(m: (number | null)[]): (number | null)[] {
  return m.map((v) => (v === null ? null : v / 1e9));
}

/** A column's sort in its own first direction (the phone select's choice). */
export function firstSort(key: ColKey): ScreenerSort {
  const col = SCR_COLUMNS.find((c) => c.key === key);
  return col ? { key, dir: col.first } : SCR_DEFAULT_SORT;
}

/** The next sort after a header press: the same column flips, another starts in its own first direction. */
export function nextSort(current: ScreenerSort, key: ColKey): ScreenerSort {
  if (current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return firstSort(key);
}

/** The words for a sort direction: "High to low", "Low to high". */
export function sortWords(dir: SortDir): string {
  return dir === "asc" ? "Low to high" : "High to low";
}

/** A change cell: the signed percent at two decimals (sign and colour, no triangle); 0.00% muted with no sign; "new"
 * when the subnet registered after the anchor; "n/a" when a reading is missing. */
export function changeCell(x: HistoryChange | undefined): { text: string; dir: "up" | "down" | "flat" | "new" | "na" } {
  if (x === "new") return { text: "new", dir: "new" };
  if (x === null || x === undefined || !Number.isFinite(x)) return { text: "n/a", dir: "na" };
  return { text: signedPct(x, 2), dir: direction(x, 2) };
}

/** A logo's stand-in (no logo on chain, or the logo route answered 404): the first letter or digit of the name, upper
 * case ("S" when there is none), on a disc in one of the six categorical colours by netuid (the same subnet always
 * gets the same one; the colour is decoration, the row's text names the subnet). */
export function monogram(name: string): string {
  const m = /[\p{L}\p{N}]/u.exec(name);
  return m ? m[0].toUpperCase() : "S";
}

export function monogramSlot(netuid: number): number {
  return (Math.abs(Math.trunc(netuid)) % 6) + 1;
}

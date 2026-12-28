// The subnet screener (BUILD-SPEC 7.9, hub v3): one row per subnet, the columns, the sort and the cell text. Used by
// the server (the first render: app/(swarm)/swarm/hub/_components/Screener.tsx builds the rows) and the browser
// (sorting, ScreenerTable.tsx), so both order rows the same way; no locale-dependent comparisons. Pure: run-time
// imports only from the hub's pure modules, by .ts path.
//
// Columns, in the order of Jesus's reference screener: Cap # (rank by market cap), Subnet (logo, name, SN), Emission
// (share), Price τ, then the alpha price's change in TAO over 1H, 4H and 1D (the row's own price, the 5-minute
// snapshot's, against the block closest in time to 1 hour, 4 hours and 1 day before the archive head,
// lib/hub/bittensorRecent.ts: one basis with the Price column and with the browser's live prices), 1W and 1M (the 30-day history's 7D and
// 30D: the 5-minute snapshot against the blocks exactly 50,400 and 216,000 before the history's head,
// lib/hub/btHistory.ts), MCap τ (market cap), Vol 24h τ and Vol/Cap (the TAO swapped through the subnet's pool in the
// 24 hours to the archive head, and that over market cap), Liquidity τ (the TAO in the subnet's pool, the chain's
// tao_in), Root Prop (the chain's root proportion; Vol 24h, Vol/Cap and Root Prop come with the 1H to 1D read,
// lib/hub/subnetFlows.ts flowCells), Flow 1D τ after Vol 24h (stake in minus stake out over the same 24 hours, from the
// same read; Dec 14, 2026), and Last 7 days (a line of the 30-day history's prices from the 1W block to now, weekSpark;
// not a sort column).
//
// A τ or $ switch (Dec 14, 2026) shows Price, MCap, Vol 24h, Liquidity and Flow in dollars at the page's live TAO price
// (MONEY_COLS, moneyText); the changes stay changes of the TAO price and say so in their headers ("1D τ", colLabel).
import { RECENT_SPANS, hourAt, priceOf, recentChanges, spanFits, type AnchorTimes, type PriceReading, type SubnetRecent } from "./bittensorRecent.ts";
import { compact, compactAmount, compactUsd, direction, sig6, signedAmount, signedPct, usdAmount, usdPrice } from "./format.ts";
import { priceTau } from "./screener.ts";
import { flowCells, type FlowValue } from "./subnetFlows.ts";
import { KEPT_LOGOS } from "./subnetLogos.ts";
import { tradeCosts } from "./tradeCost.ts";
import { linePath } from "./viz/marks.ts";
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
  /** TAO in the subnet's pool (the chain's tao_in), exactly as read; null when it is not a finite number. */
  poolTao: number | null;
  emissionShare: number | null;
  emissionOn: boolean;
  started: boolean;
  h1: HistoryChange;
  h4: HistoryChange;
  d1: HistoryChange;
  w1: HistoryChange;
  m1: HistoryChange;
  /** TAO swapped through the subnet's pool in the 24 hours to the archive head (SubtensorModule.SubnetVolume), that
   * over the market cap (a fraction), and the chain's RootProp (a fraction); null for n/a (lib/hub/subnetFlows.ts). */
  vol24h: number | null;
  volCap: number | null;
  rootProp: number | null;
  /** TAO flow (SubtensorModule.SubnetTaoFlow: stake in minus stake out) over the 24 hours of Vol 24h and over 7 days,
   * signed; "new" for a subnet registered after the window started; "out" for a subnet the window's pool check left out
   * (an empty cell); null for n/a or a window no subnet passed (lib/hub/subnetFlows.ts). */
  flow1d: FlowValue;
  flow7d: FlowValue;
  /**
   * The chain names a logo or a website that passed the checks (the logo route then serves the logo, else the website's
   * icon; else the page shows the monogram): the version of the image's URL (logoVersion, 8 hex digits: a new URL on
   * chain is a new image URL, logoSrc), or null.
   */
  logo: string | null;
  /**
   * The one-way cost of a buy of 10, 100 and 1,000 TAO against the spot price, fee included (fractions, six significant
   * digits), from the 5-minute snapshot's own price, pool and fee rate (lib/hub/tradeCost.ts; TAO hub B4, Dec 15, 2026):
   * the detail's Cost 100τ and the screener's How lines. A live price never moves it. Absent when the pool cannot be
   * priced (an older snapshot without alpha in, an unread fee rate).
   */
  tc?: [number, number, number];
  /** Website and GitHub from the subnet's on-chain identity, https only (checked in lib/hub/bittensorIdentity.ts). */
  web?: string;
  gh?: string;
  /**
   * The prices the five changes are measured from, in rao per alpha (whole numbers: the chain's own unit, so a/1e9 is
   * exactly the server's TAO price), in the order of LIVE_CHANGE_KEYS (h1, h4, d1, w1, m1); null where that change is
   * not a number ("new", n/a). The browser measures its live price from them (lib/hub/live.ts liveScreenerItems), with
   * the server's own formula. Absent when no change is a number.
   */
  a?: (number | null)[];
  /** The later prices the 1H is measured from as the live price moves on (bittensorRecent.ts hourAnchors), in rao. */
  hs?: (number | null)[];
  /** Alpha price at each point of the 30-day frame (the screener's `monthT`) in rao per alpha (whole numbers: the
   * chain's own unit, exact and about a third shorter than TAO decimals; monthPrices() turns them back into TAO);
   * null before the subnet's registration or in a gap. Absent without the history. */
  m?: (number | null)[];
};

export type ColKey =
  | "rank"
  | "netuid"
  | "emissionShare"
  | "priceTao"
  | "h1"
  | "h4"
  | "d1"
  | "w1"
  | "m1"
  | "marketCapTao"
  | "vol24h"
  | "flow1d"
  | "volCap"
  | "poolTao"
  | "rootProp";
export type SortDir = "asc" | "desc";
export type ScreenerSort = { key: ColKey; dir: SortDir };
/** The columns from the 5-minute archive read: the changes, the 24h volume, the 1D flow and the root proportion (n/a
 * together when it is missing). */
export const RECENT_COLS: ColKey[] = ["h1", "h4", "d1", "vol24h", "flow1d", "volCap", "rootProp"];
/** The changes from the 30-day history (n/a together when it is missing). */
export const MONTH_COLS: ColKey[] = ["w1", "m1"];

/** The sort columns in order (the reference screener's) and their short one-line headers (τ for TAO); `option` is the
 * sort select's wording; `first` the direction a header sorts in on its first press. Last 7 days follows, unsorted. */
export const SCR_COLUMNS: { key: ColKey; label: string; option: string; first: SortDir }[] = [
  { key: "rank", label: "Cap #", option: "Market cap rank", first: "asc" },
  { key: "netuid", label: "Subnet", option: "Subnet number", first: "asc" },
  { key: "emissionShare", label: "Emission", option: "Emission share", first: "desc" },
  { key: "priceTao", label: "Price τ", option: "Price", first: "desc" },
  { key: "h1", label: "1H", option: "1H change", first: "desc" },
  { key: "h4", label: "4H", option: "4H change", first: "desc" },
  { key: "d1", label: "1D", option: "1D change", first: "desc" },
  { key: "w1", label: "1W", option: "1W change", first: "desc" },
  { key: "m1", label: "1M", option: "1M change", first: "desc" },
  { key: "marketCapTao", label: "MCap τ", option: "Market cap", first: "desc" },
  { key: "vol24h", label: "Vol 24h τ", option: "Volume 24h", first: "desc" },
  { key: "flow1d", label: "Flow 1D τ", option: "Flow 1D", first: "desc" },
  { key: "volCap", label: "Vol/Cap", option: "Volume over market cap", first: "desc" },
  { key: "poolTao", label: "Liquidity τ", option: "Liquidity", first: "desc" },
  { key: "rootProp", label: "Root Prop", option: "Root proportion", first: "desc" },
];

export const SCR_DEFAULT_SORT: ScreenerSort = { key: "marketCapTao", dir: "desc" };

/** The changes a live price moves, in the order of a ScreenerItem's anchor prices (`a`). */
export const LIVE_CHANGE_KEYS = ["h1", "h4", "d1", "w1", "m1"] as const;

/**
 * The one number column a phone shows next to Subnet and Price (the table is too wide for all of them): the sorted
 * column when it is a change, emission share, volume, Flow, Vol/Cap, liquidity or Root Prop (and not hidden), else 1D. The default market cap order is already the row
 * order, so a phone's first view shows the 1D change instead of market cap; sorting by any change brings that one into
 * view.
 */
export function phoneColumn(key: ColKey, hidden: readonly ColKey[] = []): ColKey {
  return key === "rank" || key === "netuid" || key === "priceTao" || key === "marketCapTao" || hidden.includes(key) ? "d1" : key;
}
/** Rows shown before "Show all": the top 10 by the chosen sort and direction, at every width (Jesus, Dec 16, 2026:
 * "condense it to the top performing on the metric they want to track and then a show more button for the rest"). */
export const SCR_FIRST = 10;

/** The fold button's words: "Show all 139 subnets" while folded, "Show top 10" while open. */
export function moreWords(open: boolean, count: number): string {
  return open ? `Show top ${SCR_FIRST}` : `Show all ${count} subnets`;
}

/**
 * Text as the search compares it, the query and the names alike: accents dropped and full-width forms made plain
 * (NFKD), zero-width characters removed, lower case without locale rules (the same in every browser), τ read as t (so
 * "hotfloat" finds "hoτfloaτ"), and spaces collapsed and trimmed.
 */
export function findFold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u200b-\u200d\u2060\ufeff]/g, "")
    .toLowerCase()
    .replace(/\u03c4/g, "t")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Text with spaces and punctuation set aside: the fold (findFold), then letters and digits only ("404 gen", "404gen"
 * and "404-GEN" all read 404gen; "lium io" reads liumio). Both subnet searches use it (findAt): the screener's own and
 * the quick subnet search in the sidebar and the top bar (Dec 16, 2026).
 */
export function findKey(s: string): string {
  return findFold(s).replace(/[^\p{L}\p{N}]/gu, "");
}

/** A name as the searches read it: its fold, its key (findKey) and where each of its words starts in the key. */
type NameWords = { fold: string; key: string; starts: number[] };
// each name's reading, kept (about 140 names, and they rarely change)
const nameWords = new Map<string, NameWords>();
function wordsOf(name: string): NameWords {
  let w = nameWords.get(name);
  if (w) return w;
  const fold = findFold(name);
  let key = "";
  const starts: number[] = [];
  let inWord = false;
  for (const ch of fold) {
    if (/\p{M}/u.test(ch)) continue;
    const letter = /[\p{L}\p{N}]/u.test(ch);
    if (letter && !inWord) starts.push(key.length);
    if (letter) key += ch;
    inWord = letter;
  }
  w = { fold, key, starts };
  if (nameWords.size > 2000) nameWords.clear();
  nameWords.set(name, w);
  return w;
}

/**
 * Where search text (folded: findFold) is found in a subnet's name: 0 at the name's start, more than 0 within it, -1
 * not at all. Found: the folded name contains the text, or, spaces and punctuation set aside on both sides (findKey),
 * the text begins where one of the name's words begins ("lium io" and "liumio" find lium.io, "404gen" finds 404-GEN,
 * "datauniverse" finds Data Universe; "tar" never finds agent-arena across its hyphen). The screener's search and the
 * quick subnet search both match by it, so "Open the screener" with the quick search's text shows every subnet that
 * search listed.
 */
export function findAt(name: string, text: string): number {
  if (!text) return -1;
  const w = wordsOf(name);
  const at = w.fold.indexOf(text);
  if (at === 0) return 0;
  const key = findKey(text);
  const word = key ? w.starts.find((s) => w.key.startsWith(key, s)) : undefined;
  if (word === 0) return 0;
  return at > 0 ? at : word !== undefined ? word : -1;
}

/**
 * The screener's search (Dec 16, 2026: "a little search bar if they wanna lookup a specific subnet"), read once per
 * query: null for no search (the fold as before): an empty field, or a subnet number's prefix alone ("SN", "#",
 * "subnet", typed on the way to "SN64", so the table does not flash empty); else the folded text (findFold); the subnet
 * number it names ("64", "SN64", "sn 64", "sn-64", "#64", "subnet 64"), or null; and whether it is also looked for in
 * the names (any text but a prefixed number, which names a number only; a bare "64" is looked for in both).
 */
export type FindQuery = { text: string; netuid: number | null; inName: boolean };
const FIND_PREFIX = /^(?:sn|subnet|#)[ .:#-]*$/;
const FIND_NUMBER = /^(?:(sn|subnet|#)[ .:#-]*)?(\d{1,5})$/;
export function parseFind(raw: string): FindQuery | null {
  const text = findFold(raw);
  if (!text || FIND_PREFIX.test(text)) return null;
  const m = FIND_NUMBER.exec(text);
  return { text, netuid: m ? Number(m[2]) : null, inName: !m || !m[1] };
}

/**
 * Whether a subnet matches a search: a number ("64", "SN64", "sn 64", "#64") matches that netuid exactly (never SN164);
 * other text matches the name as findAt reads it (part of the folded name, or from the start of one of its words with
 * spaces and punctuation set aside: "lium io" finds lium.io, "404gen" finds 404-GEN); and a bare number also matches
 * the names that contain those digits ("4" finds SN4, 404-GEN and rec4ll).
 */
export function findMatch(item: { netuid: number; name: string }, q: FindQuery): boolean {
  if (q.netuid !== null && item.netuid === q.netuid) return true;
  return q.inName && findAt(item.name, q.text) >= 0;
}

/** The rows a search keeps, in their given (sorted) order; every row for no search. */
export function findItems<T extends { netuid: number; name: string }>(rows: T[], raw: string): T[] {
  const q = parseFind(raw);
  return q ? rows.filter((r) => findMatch(r, q)) : rows;
}

/** How a row of the table shows: on screen (""), behind "Show all" ("r-more"), or set aside by a search ("r-out"). */
export type RowFold = "" | "r-more" | "r-out";

/**
 * The table's rows as the fold and the search show them, every row kept (a row a search sets aside is hidden, never
 * unmounted, so an open detail keeps its range and a logo its state): with no search, the first SCR_FIRST on screen and
 * the rest behind "Show all"; while searching, every match on screen (from all the rows, in their order) and the rest
 * set aside, the fold and its button out of the way. `count`: the matches (every row with no search).
 */
export function screenerFold<T extends { netuid: number; name: string }>(
  rows: readonly T[],
  raw: string,
): { searching: boolean; count: number; fold: RowFold[] } {
  const q = parseFind(raw);
  if (!q) return { searching: false, count: rows.length, fold: rows.map((_, i) => (i >= SCR_FIRST ? "r-more" : "")) };
  let count = 0;
  const fold = rows.map((r): RowFold => {
    if (!findMatch(r, q)) return "r-out";
    count++;
    return "";
  });
  return { searching: true, count, fold };
}

/** Whether a row (by netuid) is on screen: not set aside by a search, and not behind a closed "Show all". */
export function rowOnScreen<T extends { netuid: number }>(rows: readonly T[], fold: readonly RowFold[], netuid: number | null, open: boolean): boolean {
  if (netuid === null) return false;
  const i = rows.findIndex((r) => r.netuid === netuid);
  return i >= 0 && (fold[i] === "" || (fold[i] === "r-more" && open));
}

/** The search's count for screen readers (a polite live region) and its one visible line when nothing matches. */
export function findWords(count: number): string {
  return count === 0 ? "No subnet matches" : count === 1 ? "1 subnet matches" : `${count} subnets match`;
}

/** The table's caption while searching (screen readers): ", 3 subnets match the search"; "" with no search. */
export function findCaption(searching: boolean, count: number): string {
  return searching ? `, ${findWords(count).toLowerCase()} the search` : "";
}

/**
 * E1 (Dec 14, 2026): the short change columns that are hidden, with their heatmap window, rather than show n/a on every
 * row (on Dec 7 at 17:47 UTC every subnet's 1H read n/a for over an hour).
 */
export const BLANK_HIDES: readonly ("h1" | "h4")[] = ["h1", "h4"];
/**
 * How far ahead the server looks when it renders: a 1H or 4H anchor that will no longer fit its label within this time
 * (the archive read has failed for a while) hides its column now, so the browser's live prices, measured later than the
 * page's snapshot, never turn a whole column n/a before the next refresh hides it. 15 minutes since Dec 15, 2026 (10
 * before): the next refresh now comes about 11 minutes after the render (the page's 10 minute revalidate). 35 since
 * Dec 28, 2026: the page is made again every half hour, and its 1H has a price for every ten minutes of it (hourAnchors).
 */
export const LAPSE_AHEAD_MS = 35 * 60_000;

/**
 * The columns to hide: each of BLANK_HIDES whose every row has no number (n/a or "new"), or, given the anchors' times
 * and the time the rows are measured at (`nowTs`, the server's snapshot), whose anchor will not fit its label
 * LAPSE_AHEAD_MS from now. The browser calls it on its live rows without times (a column the live prices turned n/a
 * everywhere hides then too, the rare case of an archive read that has failed for a long time).
 */
export function hiddenCols(
  items: Pick<ScreenerItem, "h1" | "h4">[],
  anchorTs: AnchorTimes = {},
  nowTs: number | null = null,
): ColKey[] {
  return BLANK_HIDES.filter((k) => {
    const span = RECENT_SPANS.find((s) => s.key === k);
    const t = k === "h1" && typeof nowTs === "number" ? hourAt(anchorTs, nowTs + LAPSE_AHEAD_MS).ts : anchorTs[k];
    if (span && typeof t === "number" && typeof nowTs === "number" && !spanFits(span.ms, t, nowTs + LAPSE_AHEAD_MS)) return true;
    return !items.some((it) => typeof it[k] === "number" && Number.isFinite(it[k]));
  });
}

/** The table's unit: TAO (the default) or US dollars at the page's TAO price. */
export type ScreenerUnit = "tao" | "usd";
/** Where the browser keeps the reader's choice (localStorage, read and written inside try/catch). */
export const UNIT_KEY = "swarm-hub-unit-v1";
/** The amount columns that switch to dollars ($ mode); changes, shares and the rank never do. */
export const MONEY_COLS: ColKey[] = ["priceTao", "marketCapTao", "vol24h", "poolTao", "flow1d"];
/** The change columns: in $ mode their headers name TAO ("1D τ"), since they are changes of the TAO price. */
export const CHANGE_COLS: ColKey[] = ["h1", "h4", "d1", "w1", "m1"];

/** A header in a unit: "Price τ" or "Price $", "1D" or "1D τ"; the rest as they are. */
export function colLabel(c: { key: ColKey; label: string }, unit: ScreenerUnit): string {
  if (unit === "tao") return c.label;
  if (MONEY_COLS.includes(c.key)) return c.label.replace("τ", "$");
  if (CHANGE_COLS.includes(c.key)) return `${c.label} τ`;
  return c.label;
}

/** The reader's stored choice, or TAO for anything else. */
export function parseUnit(raw: unknown): ScreenerUnit {
  return raw === "usd" ? "usd" : "tao";
}

/**
 * An amount column's text: in TAO without a price (`usd` null: TAO mode, or no TAO price), else in dollars at that
 * price. Price: 4 decimals in τ, usdPrice in $ ("$16.83", "$0.4567"); MCap and Liquidity compact ("716K", "$108M"); Vol
 * 24h compact, never "0" when it is not ("<0.01", "<$0.01"); Flow signed (signedAmount: "+2.09K", "-$52.1K").
 */
export function moneyText(key: "priceTao" | "marketCapTao" | "vol24h" | "poolTao" | "flow1d" | "flow7d", v: number | null, usd: number | null): string {
  const $ = typeof usd === "number" && Number.isFinite(usd) && usd > 0 ? usd : null;
  if (v === null || !Number.isFinite(v)) return "n/a";
  switch (key) {
    case "priceTao":
      return $ === null ? priceTau(v) : usdPrice(v * $);
    case "vol24h":
      return $ === null ? compactAmount(v) : usdAmount(v * $);
    case "flow1d":
    case "flow7d":
      return $ === null ? signedAmount(v) : signedAmount(v * $, true);
    default:
      return $ === null ? compact(v) : compactUsd(v * $);
  }
}

/** A flow's direction by its sign (teal in, coral out, muted at exactly 0). */
export function flowDir(v: number): "up" | "down" | "flat" {
  return v > 0 ? "up" : v < 0 ? "down" : "flat";
}

/** What the rows are built from (all on the server): the page's snapshot rows with their 7D and 30D, each subnet's
 * registration block, the 5-minute archive read, the identities and the 30-day prices (null: that source is missing). */
export type ScreenerInput = {
  rows: (Pick<SubnetRow, "netuid" | "name" | "priceTao" | "marketCapTao" | "poolTao" | "emissionShare" | "emissionOn" | "started" | "alphaInTao" | "feeRate"> & {
    ch7?: HistoryChange;
    ch30?: HistoryChange;
    ref7?: number | null;
    ref30?: number | null;
  })[];
  registeredAt: Map<number, number> | null;
  recent: SubnetRecent | null;
  ids: Identities | null;
  month: Map<number, (number | null)[]> | null;
  /** When the rows' prices were read (the snapshot block's time): 1H, 4H and 1D read n/a when it is too far past their
   * anchors for the label (bittensorRecent.ts spanFits; an archive read that has failed for a while). Unchecked when
   * absent. */
  priceTs?: number | null;
  /** The later prices of the 1H (hourAnchors). */
  hour?: readonly PriceReading[];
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
 * when the subnet's registration block is unknown (it decides "new"), and are measured from the row's own price (the
 * Price column), so a row's changes always match its price. Vol 24h, Vol/Cap, Root Prop and the 1D and 7D flows come
 * from the archive read's flows (flowCells: null without them, Vol 24h and Vol/Cap also for a subnet registered after
 * the 1D block, whose flows read "new"), to six significant digits. */
export function screenerItems(input: ScreenerInput): ScreenerItem[] {
  const rank = ranks(input.rows);
  return input.rows.map((r) => {
    const reg = input.registeredAt ? input.registeredAt.get(r.netuid) : undefined;
    const short =
      input.recent && reg !== undefined
        ? recentChanges(input.recent, r.netuid, reg, { price: r.priceTao, ts: input.priceTs ?? null })
        : { h1: null, h4: null, d1: null };
    const id = input.ids && Object.hasOwn(input.ids, String(r.netuid)) ? input.ids[String(r.netuid)] : undefined;
    const m = input.month ? input.month.get(r.netuid) : undefined;
    const fl = flowCells(input.recent ? input.recent.flows : null, r.netuid, r.marketCapTao, reg ?? null);
    const item: ScreenerItem = {
      netuid: r.netuid,
      name: r.name,
      rank: rank.get(r.netuid) ?? null,
      priceTao: r.priceTao,
      marketCapTao: r.marketCapTao,
      poolTao: Number.isFinite(r.poolTao) ? r.poolTao : null,
      emissionShare: r.emissionShare,
      emissionOn: r.emissionOn,
      started: r.started,
      h1: short.h1,
      h4: short.h4,
      d1: short.d1,
      w1: r.ch7 === undefined ? null : r.ch7,
      m1: r.ch30 === undefined ? null : r.ch30,
      vol24h: sig6(fl.vol24hTao),
      volCap: sig6(fl.volCap),
      rootProp: sig6(fl.rootProp),
      flow1d: typeof fl.flow1d === "number" ? sig6(fl.flow1d) : fl.flow1d,
      flow7d: typeof fl.flow7d === "number" ? sig6(fl.flow7d) : fl.flow7d,
      logo: logoOf(r.netuid, id),
    };
    // the anchor prices of the changes that are numbers (the same readings the server measured them from)
    const refs: (number | null)[] = [
      ...RECENT_SPANS.map((span) => {
        if (typeof short[span.key] !== "number" || !input.recent) return null;
        const at = input.recent.anchors.find((x) => x.key === span.key);
        return at ? priceOf(at.prices, r.netuid) : null;
      }),
      typeof item.w1 === "number" ? (r.ref7 ?? null) : null,
      typeof item.m1 === "number" ? (r.ref30 ?? null) : null,
    ];
    const a = refs.map((p) => (p !== null && Number.isFinite(p) && p > 0 ? Math.round(p * 1e9) : null));
    if (a.some((x) => x !== null)) item.a = a;
    if (input.hour?.length && typeof item.h1 === "number") {
      item.hs = input.hour.map((s) => {
        const p = priceOf(s.prices, r.netuid);
        return p !== null && Number.isFinite(p) && p > 0 ? Math.round(p * 1e9) : null;
      });
    }
    // the trade cost at the snapshot's own price and pool (never a live price)
    const tc = tradeCosts(r);
    if (tc) item.tc = [sig6(tc[0]) as number, sig6(tc[1]) as number, sig6(tc[2]) as number];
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
 * every browser. `gone` columns (their source missing) sort as all missing. */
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

/** The "Last 7 days" line's drawing box (its viewBox); CSS stretches it across its cell, the stroke kept at 1.5 px. */
export const SPARK_W = 96;
export const SPARK_H = 22;
const WEEK_MS = 7 * 86_400_000;
/** Kept clear at the top and bottom, so the 1.5 px line with round caps is never cut. */
const SPARK_INSET = 1.5;

/**
 * A row's "Last 7 days" cell: its 30-day prices (the item's `m`, rao per alpha) on the frame `t` (the screener's
 * monthT), from `from` to the frame's last point (now), beside the row's 1W change `w1`. `from` is the frame index of
 * the 1W anchor block (the history's head minus 50,400), so the line runs between the 1W change's two readings; when
 * that block has no sample (null), the point closest in time to 7 days before the last. x by time, y from the lowest
 * to the highest price in the window; a reading missing in the window breaks the line (never interpolated). `dir` is
 * the 1W cell's own direction (changeCell), so the line and the 1W cell always agree. Only beside a 1W number: "new"
 * when 1W is "new" (the subnet registered inside the week: the 1W cell's word), null (n/a) when 1W is n/a or the
 * window has fewer than two readings.
 */
export function weekSpark(
  m: (number | null)[] | undefined,
  t: number[] | null,
  from: number | null,
  w1: HistoryChange | undefined,
): { d: string; dir: "up" | "down" | "flat" } | "new" | null {
  if (w1 === "new") return "new";
  const c = changeCell(w1);
  if (c.dir === "na" || c.dir === "new") return null;
  if (!m || !t || t.length < 2 || m.length !== t.length) return null;
  const last = t.length - 1;
  const start = from !== null && Number.isInteger(from) && from >= 0 && from < last ? from : closestIndex(t, t[last] - WEEK_MS);
  const at = (i: number) => (typeof m[i] === "number" && Number.isFinite(m[i]) ? (m[i] as number) : null);
  const vals: number[] = [];
  for (let i = start; i <= last; i++) {
    const v = at(i);
    if (v !== null) vals.push(v);
  }
  const t0 = t[start];
  const span = t[last] - t0;
  if (vals.length < 2 || !(span > 0)) return null;
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const x = (i: number) => ((t[i] - t0) / span) * SPARK_W;
  const y = (v: number) => (hi === lo ? SPARK_H / 2 : SPARK_INSET + ((hi - v) / (hi - lo)) * (SPARK_H - 2 * SPARK_INSET));
  // the line's points on the 1/10 px grid, written short (lib/hub/viz/marks.ts linePath: absolute first, then relative)
  const d = linePath(Array.from({ length: last - start + 1 }, (_, k) => {
    const v = at(start + k);
    return v === null ? null : [x(start + k), y(v)];
  }));
  return { d, dir: c.dir };
}

function closestIndex(t: number[], target: number): number {
  let best = 0;
  for (let i = 1; i < t.length; i++) if (Math.abs(t[i] - target) < Math.abs(t[best] - target)) best = i;
  return best;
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

/** FNV-1a, 32 bit, as 8 hex digits: a logo URL's version in the page's image URL (a new logo is a new URL). */
export function logoVersion(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** The version of a subnet's logo: its URL on chain, else its website, else the copy we keep (subnetLogos.ts); null: none. */
export function logoOf(netuid: number, id: { logo?: string; web?: string } | undefined): string | null {
  const link = id?.logo || id?.web || (KEPT_LOGOS.has(netuid) ? `kept:${netuid}` : "");
  return link ? logoVersion(link) : null;
}

/** A subnet's logo on our own route (app/(swarm)/swarm/api/hub/logo/[netuid]), versioned by its URL on chain; `big`:
 * 192 px instead of 96, for the places that draw it at 48 CSS px or more. */
export function logoSrc(netuid: number, version: string, big = false): string {
  return `/swarm/api/hub/logo/${netuid}${big ? "/big" : ""}?v=${version}`;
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

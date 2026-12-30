"use client";

import { Fragment, memo, startTransition, useCallback, useDeferredValue, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from "react";
import type { AnchorTimes, RecentKey } from "@/lib/hub/bittensorRecent";
import {
  MONTH_COLS,
  RECENT_COLS,
  SCR_COLUMNS,
  SCR_DEFAULT_SORT,
  SCR_FIRST,
  changeCell,
  colLabel,
  findCaption,
  findWords,
  firstSort,
  flowDir,
  hiddenCols,
  moneyText,
  moreWords,
  nextSort,
  SCR_STEP,
  phoneColumn,
  rowOnScreen,
  rowsDrawn,
  screenerFold,
  sortItems,
  sortWords,
  type ColKey,
  type RowFold,
  type ScreenerItem,
  type ScreenerSort,
  type ScreenerUnit,
} from "@/lib/hub/bittensorScreener";
import type { HistoryChange } from "@/lib/hub/btHistory";
import { dataValue, num, sharePct, usdPrice, etTime } from "@/lib/hub/format";
import { dollarCols, inDollars, liveHour, liveRanks, liveScreenerItems, liveTaoUsd, withHeld, type LiveChain, type TaoThen } from "@/lib/hub/live";
import { emissionCell, rootPropCell } from "@/lib/hub/screener";
import type { FlowValue } from "@/lib/hub/subnetFlows";
import { useBack } from "../../_member/back";
import Shape from "../../subnets/_components/Shape";
import { setUnit, useUnit } from "../../subnets/_components/unit";
import Seg from "./charts/Seg";
import CompareBar from "./CompareBar";
import { useLiveChain, useLiveMids, useStill } from "./liveData";
import { Val } from "./Num";
import ScreenerLogo from "./ScreenerLogo";
import SubnetDetail, { type Daily, type TaoUsd } from "./SubnetDetail";
import { setOpenCost } from "./costStore";
import { goFind, landRow, markRow, onQuickGo, publishQuickRows, type QuickGo } from "./quickFindStore";

/** The order picked, and whether every row is shown. */
type TableSet = { sort: ScreenerSort; all: boolean };
const START: TableSet = { sort: SCR_DEFAULT_SORT, all: false };
const isSet = (x: unknown): x is TableSet => {
  const s = x as TableSet | null;
  return typeof s?.all === "boolean" && SCR_COLUMNS.some((c) => c.key === s.sort?.key) && (s.sort.dir === "asc" || s.sort.dir === "desc");
};

/**
 * The 5-minute archive read behind 1H, 4H and 1D: its head block's time, and each anchor's block and time; and the
 * flows' window starts (`d1`, `w1`: the block, null when that window is not shown) and head, for Flow's hover title.
 */
export type RecentInfo = {
  asOf: number;
  head: number;
  anchors: { key: RecentKey; block: number | null; ts: number | null }[];
  flows?: { head: number; d1: number | null; w1: number | null } | null;
};

/** The 30-day history's comparison blocks behind 1W and 1M (null: the archive could not answer for that block). */
export type MonthAnchors = { w1: { block: number; ts: number } | null; m1: { block: number; ts: number } | null };

/**
 * Panel H body (browser): every subnet in one compact table at the density of Jesus's reference screener (32 px rows
 * on a desktop, small mono figures). Each numeric header is a sort button (aria-sort on its th; market cap, high to
 * low, first); below 1,024 px a "Sort by" select and a direction button sit above the table, where header buttons are
 * small targets. The Subnet cell is a button that opens the row's detail under it (one at a time, aria-expanded). Last
 * 7 days is the week in candlesticks, one for every 12 hours (Jesus, Dec 28, 2026: "The charts on subnet screener should
 * be candlesticks not base lines"), drawn for the rows on screen, not a sort column. Two subnets to put side by side are
 * on top of it all (CompareBar.tsx). The table fits a
 * window of about 1,420 px and up whole (1,440 does); narrower, it scrolls sideways inside its panel with the Subnet
 * column pinned and the box's right edge faded until the end is reached.
 * Below a 600 px panel (phones) it shows Cap #, Subnet, Price and one more column (data-phone: the sorted one when it is
 * a change, emission share, volume, Vol/Cap, liquidity or Root Prop, else 1D), so a change (the sorted one, or 1D) is
 * always on screen. The top 10 by the chosen sort and direction first, at every width, the rest with "Show all" (Dec 16,
 * 2026; 30 before), which are the ones that come with the page (Dec 30, 2026).
 * 1H, 4H, 1D, Vol 24H, Vol/Cap and Root Prop read n/a only when the server has no archive read for them at all, 1W, 1M
 * and Last 7 days only without the 30-day history: an old read still shows its numbers (the age of data never hides a
 * column). The change headers' hover titles name their comparison block and its time.
 * Live (lib/hub/live.ts): once the chain's live prices are from a newer block than the snapshot (`block`), each row's
 * Price, 1H to 1M, MCap and Vol/Cap follow them, measured from the server's own anchor prices; the rows keep the order
 * and Cap # of the page's last refresh (sorting the server's numbers), so no row moves under the reader's eyes.
 * Dec 14, 2026 (Jesus: "build them out"): Flow 1D τ after Vol 24H (stake in minus stake out, teal in, coral out, "new"
 * for a subnet under a day old; hidden when no subnet passed the server's pool check; a subnet left out by it has an
 * empty cell); a 1H or 4H column with no number on any row is hidden, never shown blank (`hide` from the server, and the same check on the live rows, bittensorScreener.ts
 * hiddenCols); and a τ or $ switch in the tools row at every width: in $ the amount columns read dollars at the page's
 * TAO price (Hyperliquid's live mid once newer than the server's), the column widths stay (fixed widths, the same
 * cells), and the choice is the subnet pages' own, kept in this browser (subnets/_components/unit.ts). $ is disabled
 * without a TAO price. Since Dec 29, 2026 it starts in dollars like every other page, its changes and its week too.
 * Dec 16, 2026 (Jesus: "Maybe a little search bar if they wanna lookup a specific subnet"): a search field in the tools
 * row, after the τ or $ switch in the markup and on screen alike (its own full-width line under 1,024 px, right of the
 * switch in the panel's header from 1,024 px). While it has text, every subnet that matches (its number, or part of its
 * name: bittensorScreener.ts screenerFold) shows in the current order, the fold and its button set aside; one line says
 * when none does, and a polite live region gives the count. Only the rows to be seen are in the page (Dec 30, 2026, Jesus:
 * "check if we can get the site running more smooth"; all 146 of them were, seven thousand elements that every tap went
 * through): the first ones, and more as the reader comes near their end (bittensorScreener.ts rowsDrawn), with an empty row
 * as tall as those to come under them. The row whose details are open stays, hidden by its class when a search or the fold
 * sets it aside, so the detail keeps its range. The filter runs on a deferred copy of the text. An open detail shows only
 * with its row. Clearing it (its clear button, Escape or deleting the text) brings back the fold as it was. Hidden
 * without JavaScript, like the fold's button; the server and hydration render it empty, and text typed before
 * hydration is taken up once it ends.
 * Dec 16, 2026 (Jesus: "a tab on the top so i can just search subnets really fast"): the quick search in the sidebar
 * and the top bar (QuickFind.tsx) has no list of its own: this table hands it its live rows (quickFindStore.ts, the
 * same array, nothing copied into the page) and takes its choices. A subnet: its row is shown (this search is set to
 * the subnet when the row is not on screen, so a row past the top 10 shows too, and cleared when a filter hides a
 * row that shows without one), its detail opened, the panel's head brought into view with the row (or, for a row far
 * down, the row just under the sticky bars), the row focused and marked for a moment. "Open the screener": the panel,
 * this search set to the text typed there, if any; with nothing typed, a filter the quick search left is cleared
 * (quickFindStore.ts goFind). The address never changes.
 */
const STILL_COLS: ColKey[] = ["h1", "h4"];
/** No hidden columns (one array, so the columns and the memoized rows keep their identity between renders). */
const NO_HIDE: ColKey[] = [];

export default function ScreenerTable({
  items: served,
  block,
  recent,
  anchorTs,
  monthAnchors,
  histAsOf,
  daily,
  taoUsd = null,
  then = null,
  hide = NO_HIDE,
  base,
}: {
  items: ScreenerItem[];
  /** The snapshot's block (live prices from a newer one move the numbers). */
  block: number;
  recent: RecentInfo | null;
  /** The 1H, 4H and 1D anchors' times: a live price too far past one reads n/a for that change (lib/hub/live.ts). */
  anchorTs: AnchorTimes;
  /** The 1W and 1M comparison blocks (null: no history). */
  monthAnchors: MonthAnchors | null;
  histAsOf: number | null;
  /** The detail's TAO a day (null: the chain's snapshot is missing). */
  daily: Daily | null;
  /** The page's TAO price for the τ or $ switch and the detail's dollars (null: none, $ disabled). */
  taoUsd?: TaoUsd | null;
  /** TAO's dollar price where each change began (null: the changes stay in TAO). */
  then?: TaoThen | null;
  /** Columns the server hides (screenerData.ts): a 1H or 4H with no number, Flow 1D without a checked window. */
  hide?: ColKey[];
  /** The subnet pages' address on this host. */
  base: string;
}) {
  const bt = useLiveChain();
  // the page's TAO price at this moment: Hyperliquid's live mid once newer than the server's (six significant digits)
  const usd = liveTaoUsd(taoUsd ? taoUsd.px : null, taoUsd ? taoUsd.at : 0, useLiveMids());
  const hasUsd = usd !== null && usd > 0;
  const chosen = useUnit();
  const unit: ScreenerUnit = chosen === "usd" && hasUsd ? "usd" : "tao";
  const rate = unit === "usd" ? usd : null;
  const rowsAt = useCallback((now: LiveChain | null) => {
    const at = liveRanks(liveScreenerItems(served, block, now, anchorTs));
    return rate === null ? at : inDollars(at, rate, then, liveHour(block, now, anchorTs));
  }, [served, block, anchorTs, rate, then]);
  const items = useMemo(() => rowsAt(bt), [rowsAt, bt]);
  const inUsd = useMemo(() => dollarCols(then), [then]);
  // the quick search reads these rows (no copy) while its results are open; none once the table goes. Far from the
  // screen this panel keeps its last chain read (liveStore.ts PanelGate) while the search stays live: with the rows go
  // their read and the same derivation for a newer one
  useEffect(() => publishQuickRows(items, bt, rowsAt, rate), [items, bt, rowsAt, rate]);
  useEffect(() => () => publishQuickRows([]), []);
  // a column reads n/a only when its read is missing altogether
  const recentGone = recent === null;
  const monthGone = histAsOf === null;
  const gone = useMemo<ColKey[]>(() => [...(recentGone ? RECENT_COLS : []), ...(monthGone ? MONTH_COLS : [])], [recentGone, monthGone]);
  // hidden columns: the server's, and a 1H or 4H the live prices turned n/a on every row (E1: never a blank column)
  // and both while the chain stands still: its last block's 1H is not the past hour's
  const still = useStill() !== null;
  const hidden = useMemo<ColKey[]>(() => {
    const live = hiddenCols(items).filter((k) => !hide.includes(k));
    if (still) return [...new Set([...hide, ...STILL_COLS])];
    return live.length ? [...hide, ...live] : hide;
  }, [items, hide, still]);
  const cols = useMemo(() => SCR_COLUMNS.filter((c) => !hidden.includes(c.key)), [hidden]);
  const [{ sort: picked, all }, put] = useBack("screener", START, isSet);
  // a sort on a column that is now hidden falls back to the default order (the choice returns with the column)
  const sort = hidden.includes(picked.key) ? SCR_DEFAULT_SORT : picked;
  // how many of the rows to be seen are in the page
  const [most, setMost] = useState(SCR_STEP);
  // the search field's text (empty on the server and at hydration); while it has any, the matches replace the fold
  const [find, setFind] = useState("");
  const findRef = useRef<HTMLInputElement>(null);
  const findId = useId();
  // text typed into the field before hydration ended (the head script shows it early): React keeps it in the box but
  // not in `find`, so it is taken up here, after hydration (no mismatch)
  useEffect(() => {
    const typed = findRef.current?.value;
    if (typed) setFind(typed);
  }, []);
  // the filter follows a deferred copy of the text, so typing stays quick on a phone while the rows catch up
  const query = useDeferredValue(find);
  const tableRef = useRef<HTMLTableElement>(null);
  // another order: as many rows as the screen stands on, and the others once it comes to them
  const sortBy = (next: ScreenerSort) => {
    setMost(inView(tableRef.current));
    put((was) => ({ ...was, sort: next }));
  };
  // "Show top 10" at the foot of all the rows: once they fold away the button would sit far above the window (in the
  // Attention Cycle at 1,440), so it is brought back into view with the rows above it, keeping its focus on screen
  const toggleAll = (btn: HTMLButtonElement) => {
    put((was) => ({ ...was, all: !all }));
    setMost(inView(tableRef.current));
    if (!all) return;
    requestAnimationFrame(() => {
      const r = btn.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) btn.scrollIntoView({ block: "end" });
    });
  };
  const [openId, setOpenId] = useState<number | null>(null);
  const toggleRow = useCallback((netuid: number) => setOpenId((o) => (o === netuid ? null : netuid)), []);
  // the open detail row spans the columns on screen: spanning the phone's hidden ones too would add empty columns that
  // squeeze the Subnet column (it takes what is left); counted again when the sort or the panel's width changes them
  const [span, setSpan] = useState(SCR_COLUMNS.length + 1);
  useLayoutEffect(() => {
    const table = tableRef.current;
    if (openId === null || !table || !table.tHead) return;
    const head = table.tHead.rows[0];
    const count = () => setSpan([...head.cells].filter((c) => c.getClientRects().length > 0).length || cols.length + 1);
    count();
    const ro = new ResizeObserver(count);
    ro.observe(table.parentElement ?? table);
    return () => ro.disconnect();
  }, [openId, sort, cols]);
  // the order is that of the numbers on the screen (Jesus, Dec 29, 2026: "the 1h losses and gains are all over the
  // place"; it was the last refresh's until then, up to half an hour old). Only a row whose details are open stays put
  const live = useMemo(() => sortItems(items, sort.key, sort.dir, gone), [items, sort, gone]);
  const [place, setPlace] = useState<{ netuid: number; sort: ScreenerSort; at: number } | null>(null);
  if (openId === null ? place !== null : place?.netuid !== openId || place.sort !== sort) setPlace(openId === null ? null : { netuid: openId, sort, at: live.findIndex((r) => r.netuid === openId) });
  const sorted = useMemo(() => (place && place.at >= 0 ? withHeld(live, place.netuid, place.at) : live), [live, place]);
  // each row's place: on screen, behind "Show all", or set aside by a search (every match, from all rows, in order)
  const { searching, count, fold } = useMemo(() => screenerFold(sorted, query), [sorted, query]);
  const { at: drawnAt, left } = useMemo(() => rowsDrawn(sorted, fold, all, most, openId), [sorted, fold, all, most, openId]);
  // the empty row under them is as tall as the rows to come, so the page keeps its length; near the screen it asks for more
  const waitRef = useRef<HTMLTableCellElement>(null);
  useLayoutEffect(() => {
    const wait = waitRef.current;
    if (wait) wait.style.height = `${left * rowHeight(tableRef.current)}px`;
  }, [left]);
  useEffect(() => {
    const wait = waitRef.current;
    if (!wait || !left) return;
    const io = new IntersectionObserver(
      (e) => {
        const seen = e.find((x) => x.isIntersecting);
        if (!seen) return;
        // as many as the screen and the stretch under it need: a jump to the end fills in at once, not a step at a time
        const need = Math.ceil((innerHeight + 1200 - seen.boundingClientRect.top) / (rowHeight(tableRef.current) || Infinity));
        startTransition(() => setMost((m) => m + Math.max(SCR_STEP, need)));
      },
      { rootMargin: "1200px 0px" },
    );
    io.observe(wait);
    return () => io.disconnect();
  }, [left]);
  // the open row's trade costs for How to read this (costStore.ts; B4, Dec 15, 2026): the snapshot's, never live, and
  // only while its detail is on screen (a search or the fold can hide it)
  const openSeen = rowOnScreen(sorted, fold, openId, all);
  useEffect(() => {
    const it = openId === null || !openSeen ? undefined : served.find((r) => r.netuid === openId);
    setOpenCost(it && it.tc ? { netuid: it.netuid, tc: it.tc } : null);
  }, [openId, openSeen, served]);
  useEffect(() => () => setOpenCost(null), []);
  // A quick search choice (quickFindStore.ts quickGo), taken outside React's render with the table as last drawn: this
  // search set as goFind says (`quickSet`: the text the quick search last put there, forgotten once the reader types)
  // and the subnet's row opened; once the (deferred) search has caught up the effect below lands on the row, or on
  // the panel
  const drawn = useRef({ rows: sorted, find, all });
  useEffect(() => {
    drawn.current = { rows: sorted, find, all };
  });
  const quickSet = useRef<string | null>(null);
  const going = useRef<QuickGo | null>(null);
  const [goTick, setGoTick] = useState(0);
  useEffect(
    () =>
      onQuickGo((go) => {
        // a phone shows one panel of the hub at a time (lib/hub/hubParts.ts): this one, before anything is measured
        Object.assign(document.documentElement.dataset, { seg: "subnets", panel: "screener" });
        const next = goFind(go, drawn.current, quickSet.current);
        if (next !== null) {
          setFind(next);
          quickSet.current = next || null;
        }
        if (go.netuid !== null) setOpenId(go.netuid);
        going.current = go;
        setGoTick((t) => t + 1);
      }),
    [],
  );
  useEffect(() => {
    const go = going.current;
    const table = tableRef.current;
    if (!go || !table || query !== find) return;
    going.current = null;
    const btn =
      go.netuid !== null && openId === go.netuid && rowOnScreen(sorted, fold, go.netuid, all)
        ? table.querySelector<HTMLButtonElement>(`button.scr-sub[aria-controls="scr-d-${go.netuid}"]`)
        : null;
    const tr = btn ? btn.closest("tr") : null;
    if (btn && tr) {
      landRow(tr, table.closest(".panel"), document.getElementById(`scr-d-${go.netuid}`));
      // a tap or a click: the row takes the focus without a ring (Enter keeps the ring for keyboard readers)
      const quiet: FocusOptions & { focusVisible?: boolean } = go.pointer ? { preventScroll: true, focusVisible: false } : { preventScroll: true };
      btn.focus(quiet);
      markRow(tr);
      return;
    }
    // "Open the screener" (or a subnet no longer listed): the panel, at its scroll margin under the top bar
    (table.closest(".panel") ?? table).scrollIntoView({ behavior: "instant", block: "start" });
  }, [goTick, query, find, openId, sorted, fold, all]);
  const active = SCR_COLUMNS.find((c) => c.key === sort.key)!;
  const anchorTitle = (key: ColKey): string | undefined => {
    if (key === "flow1d") {
      const f = recent && !recentGone ? recent.flows : null;
      return f && f.d1 !== null ? `blocks ${num(f.d1)} to ${num(f.head)}` : undefined;
    }
    const a =
      key === "w1" || key === "m1"
        ? monthAnchors && !monthGone
          ? monthAnchors[key]
          : null
        : recent && !recentGone
          ? recent.anchors.find((x) => x.key === key)
          : undefined;
    return a && a.block !== null && a.ts !== null ? `vs block ${num(a.block)}, ${etTime(a.ts)}` : undefined;
  };
  const flowD1 = !hidden.includes("flow1d");
  const flowW1 = !!(recent && !recentGone && recent.flows && recent.flows.w1 !== null);
  const flowOn = useMemo(() => ({ d1: flowD1, w1: flowW1 }), [flowD1, flowW1]);
  const detail = useMemo(() => ({ recentGone, daily, taoUsd, flowOn, base }), [recentGone, daily, taoUsd, flowOn, base]);
  return (
    <div className={`scr more${all ? " open" : ""}${searching ? " finding" : ""}`} data-phone={phoneColumn(sort.key, hidden)} data-unit={unit}>
      <CompareBar items={served} base={base} />
      <div className="scr-tools">
        <label className="scr-sort">
          <span>Sort by</span>
          <select value={sort.key} onChange={(e) => sortBy(firstSort(e.target.value as ColKey))}>
            {cols.map((c) => (
              <option key={c.key} value={c.key}>
                {c.option}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-out scr-dir" onClick={() => sortBy({ ...sort, dir: sort.dir === "asc" ? "desc" : "asc" })}>
          <span className="sr-only">Sort direction: </span>
          {sortWords(sort.dir)}
        </button>
        <div className="scr-unit" title={hasUsd ? `1 τ = ${usdPrice(usd)}` : undefined}>
          <Seg
            label="Amounts in"
            options={[
              { value: "usd", label: "$", disabled: !hasUsd },
              { value: "tao", label: "τ" },
            ]}
            value={unit}
            onChange={(u: ScreenerUnit) => setUnit(u)}
          />
        </div>
        <div className="scr-find" role="search" aria-label="Subnet screener">
          <label className="sr-only" htmlFor={findId}>
            Filter the screener
          </label>
          <input
            ref={findRef}
            id={findId}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={40}
            placeholder="Search name or SN"
            value={find}
            onChange={(e) => {
              quickSet.current = null;
              setFind(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && find) {
                e.preventDefault();
                setFind("");
              } else if (e.key === "Enter" && window.matchMedia("(pointer: coarse)").matches) e.currentTarget.blur();
            }}
          />
          {find.trim() ? (
            <button
              type="button"
              className="scr-clear"
              aria-label="Clear search"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFind("");
                findRef.current?.focus();
              }}
            />
          ) : null}
          <span className="sr-only" role="status">
            {searching ? findWords(count) : ""}
          </span>
        </div>
      </div>
      <div className="scr-wrap" role="region" aria-label="Subnet screener, scrolls sideways" tabIndex={0} onFocus={keepHeaderInView}>
        <table className="scr-x" ref={tableRef}>
          <caption className="sr-only">{`Bittensor subnets, sorted by ${active.option}, ${sortWords(sort.dir).toLowerCase()}${unit === "usd" ? `, amounts in US dollars at ${usdPrice(usd)} per TAO` : ""}${findCaption(searching, count)}`}</caption>
          <thead>
            <tr>
              {cols.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`scr-${c.key}`}
                  aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  <button type="button" onClick={() => sortBy(nextSort(sort, c.key))} title={anchorTitle(c.key)}>
                    <span>{colLabel(c, unit, inUsd)}</span>
                    <span className={`caret ${sort.key === c.key ? `on ${sort.dir}` : c.first}`} aria-hidden="true" />
                  </button>
                </th>
              ))}
              <th scope="col" className="scr-spark">
                <span>Last 7 days</span>
                <span>7D</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {drawnAt.map((i) => {
              const r = sorted[i];
              const open = openId === r.netuid;
              return (
                <Row
                  key={r.netuid}
                  r={r}
                  cols={cols}
                  gone={gone}
                  rate={rate}
                  fold={fold[i]}
                  open={open}
                  span={open ? span : 0}
                  detail={open ? detail : null}
                  onToggle={toggleRow}
                />
              );
            })}
            {left ? (
              <tr className="scr-rest" aria-hidden="true">
                <td ref={waitRef} colSpan={span} />
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {searching && count === 0 ? <div className="scr-none">{findWords(0)}</div> : null}
      {!searching && items.length > SCR_FIRST ? (
        <button type="button" className="btn-out more-btn" aria-expanded={all} onClick={(e) => toggleAll(e.currentTarget)}>
          {moreWords(all, items.length)}
        </button>
      ) : null}
    </div>
  );
}

type DetailProps = {
  recentGone: boolean;
  daily: Daily | null;
  taoUsd: TaoUsd | null;
  flowOn: { d1: boolean; w1: boolean };
  base: string;
};

type RowProps = {
  r: ScreenerItem;
  cols: readonly (typeof SCR_COLUMNS)[number][];
  gone: ColKey[];
  rate: number | null;
  fold: RowFold;
  open: boolean;
  /** The detail row's column span (0 while closed). */
  span: number;
  /** The detail's props while open (null while closed). */
  detail: DetailProps | null;
  onToggle: (netuid: number) => void;
};

/** How tall one row is, as the table is drawn now. */
const rowHeight = (table: HTMLTableElement | null): number => table?.tBodies[0]?.rows[0]?.offsetHeight ?? 0;

/** How many rows the screen stands on, counted from the first one, with half a screen to spare: that many at once. */
function inView(table: HTMLTableElement | null): number {
  const h = rowHeight(table);
  return table && h ? Math.max(SCR_STEP, Math.ceil((innerHeight * 1.5 - table.getBoundingClientRect().top) / h)) : SCR_STEP;
}

/**
 * One subnet's row, and its detail row under it while open. Memoized: its props keep their identity while the search's
 * text changes (the live row, the columns, the detail's props), so a key press redraws only the rows that come or
 * whose `fold` changes. `fold` hides the open row (and its detail) behind "Show all" or out of a search, with a class.
 */
const Row = memo(function Row({
  r,
  cols,
  gone,
  rate,
  fold,
  open,
  span,
  detail,
  onToggle,
}: RowProps) {
  return (
    <Fragment>
      <tr className={`${fold}${open ? " scr-on" : ""}`.trim() || undefined}>
        {cols.map((c) =>
          c.key === "netuid" ? (
            <th key={c.key} scope="row" className="scr-netuid">
              <button
                type="button"
                className="scr-sub"
                aria-expanded={open}
                aria-controls={open ? `scr-d-${r.netuid}` : undefined}
                onClick={() => onToggle(r.netuid)}
              >
                <ScreenerLogo netuid={r.netuid} name={r.name} logo={r.logo} />
                <span className="scr-nm">
                  <span className="scr-name" title={r.name}>
                    {r.name}
                  </span>
                  <span className="scr-sn"><span>{`SN${r.netuid}`}</span>{r.tag ? <small>{r.tag}</small> : null}</span>
                </span>
              </button>
            </th>
          ) : (
            <td key={c.key} className={`scr-${c.key}`}>
              <Cell r={r} k={c.key} gone={gone} rate={rate} />
            </td>
          ),
        )}
        <td className="scr-spark">
          <Week k={rate === null ? r.k : (r.ku ?? r.k)} w1={gone.includes("w1") ? null : r.w1} />
        </td>
      </tr>
      {open && detail ? (
        <tr className={`scr-dr${fold ? ` ${fold}` : ""}`}>
          <td colSpan={span}>
            <SubnetDetail
              item={r}
              recentGone={detail.recentGone}
              daily={detail.daily}
              taoUsd={detail.taoUsd}
              flowOn={detail.flowOn}
              base={detail.base}
            />
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
});

/** One number cell of a row, by column (the Subnet cell is the row's header, drawn above). `rate`: the TAO price in $
 * mode (the amount columns read dollars), null in τ mode. The exact value stays in TAO in <data value>. */
function Cell({ r, k, gone, rate }: { r: ScreenerItem; k: ColKey; gone: ColKey[]; rate: number | null }) {
  switch (k) {
    case "rank":
      return <Val value={r.rank}>{r.rank === null ? "n/a" : String(r.rank)}</Val>;
    case "emissionShare":
      return r.emissionOn && r.started ? <Val value={r.emissionShare}>{emissionCell(r)}</Val> : <span className="scr-off">{emissionCell(r)}</span>;
    case "priceTao":
    case "marketCapTao":
    case "poolTao":
      return <Val value={r[k]}>{moneyText(k, r[k], rate)}</Val>;
    case "vol24h":
      return gone.includes(k) ? <span className="num na">n/a</span> : <Val value={r.vol24h}>{moneyText(k, r.vol24h, rate)}</Val>;
    case "flow1d":
      return <Flow value={gone.includes(k) ? null : r.flow1d} rate={rate} />;
    case "volCap":
      return gone.includes(k) ? <span className="num na">n/a</span> : <Val value={r[k]}>{sharePct(r[k])}</Val>;
    case "rootProp":
      // a subnet not started or switched off with no value read: blank, its Emission cell says why (rootPropCell)
      return gone.includes(k) ? <span className="num na">n/a</span> : rootPropCell(r) === "" ? null : <Val value={r[k]}>{rootPropCell(r)}</Val>;
    case "h1":
    case "h4":
    case "d1":
    case "w1":
    case "m1":
      return <Change value={gone.includes(k) ? null : r[k]} />;
    default:
      return null;
  }
}

/** Last 7 days: the week's candles, with the 1W cell's change as their name; "new" or n/a without enough of them. */
function Week({ k, w1 }: { k: string | undefined; w1: HistoryChange }) {
  const c = changeCell(w1);
  if (!k) return c.dir === "new" ? <span className="scr-new">new</span> : <span className="num na">n/a</span>;
  return (
    <span className="scr-wk">
      <Shape shape={k} label={`Last 7 days${c.dir === "na" ? "" : `: ${c.text}`}`} />
    </span>
  );
}

/** A flow cell: signed and compact, teal in and coral out, exactly 0 muted (sign and colour, no triangle); "new" for a
 * subnet younger than the window; in dollars at `rate` in $ mode. */
function Flow({ value, rate }: { value: FlowValue; rate: number | null }) {
  if (value === "new") return <span className="scr-new">new</span>;
  // left out by the window's pool check (How to read this names it): an empty cell, never n/a
  if (value === "out") return <span className="sr-only">left out</span>;
  if (value === null || !Number.isFinite(value)) return <span className="num na">n/a</span>;
  return (
    <span className={`chg ${flowDir(value)}`}>
      <data value={dataValue(value)} className="num">
        {moneyText("flow1d", value, rate)}
      </data>
    </span>
  );
}

/** A change cell: signed percent, teal up and coral down, 0.00% muted (sign and colour, no triangle). */
function Change({ value }: { value: HistoryChange }) {
  const c = changeCell(value);
  if (c.dir === "na") return <span className="num na">n/a</span>;
  if (c.dir === "new") return <span className="scr-new">new</span>;
  return (
    <span className={`chg ${c.dir}`}>
      <data value={dataValue(value as number)} className="num">
        {c.text}
      </data>
    </span>
  );
}

/**
 * A sort button that gets keyboard focus is scrolled clear of the pinned Subnet column and of the region's right edge
 * (WCAG 2.4.11, focus not obscured). The pinned edge is measured on screen: a sticky cell's box follows the scroll.
 */
function keepHeaderInView(e: FocusEvent<HTMLDivElement>) {
  const th = (e.target as HTMLElement).closest("th");
  if (!th || !th.closest("thead") || th.matches(".scr-rank, .scr-netuid")) return;
  const wrap = e.currentTarget;
  const pinned = wrap.querySelector("thead .scr-netuid");
  if (!pinned) return;
  const left = pinned.getBoundingClientRect().right - wrap.getBoundingClientRect().left;
  const min = th.offsetLeft - left;
  const max = th.offsetLeft + th.offsetWidth - wrap.clientWidth;
  if (wrap.scrollLeft > min) wrap.scrollLeft = min;
  else if (wrap.scrollLeft < max) wrap.scrollLeft = max;
}

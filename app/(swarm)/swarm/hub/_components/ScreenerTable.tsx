"use client";

import { Fragment, useLayoutEffect, useMemo, useRef, useState, type FocusEvent } from "react";
import type { RecentKey } from "@/lib/hub/bittensorRecent";
import {
  MONTH_COLS,
  RECENT_COLS,
  SCR_COLUMNS,
  SCR_DEFAULT_SORT,
  SCR_FIRST,
  changeCell,
  firstSort,
  nextSort,
  phoneColumn,
  sortItems,
  sortWords,
  SPARK_H,
  SPARK_W,
  weekSpark,
  type ColKey,
  type ScreenerItem,
  type ScreenerSort,
} from "@/lib/hub/bittensorScreener";
import type { HistoryChange } from "@/lib/hub/btHistory";
import { compact, compactAmount, num, sharePct, utcTime } from "@/lib/hub/format";
import { inServerOrder, liveScreenerItems } from "@/lib/hub/live";
import { emissionCell, priceTau } from "@/lib/hub/screener";
import { useLiveChain } from "./liveData";
import { Val } from "./Num";
import ScreenerLogo from "./ScreenerLogo";
import SubnetDetail, { type Daily } from "./SubnetDetail";

/** The 5-minute archive read behind 1H, 4H and 1D: its head block's time, and each anchor's block and time. */
export type RecentInfo = { asOf: number; head: number; anchors: { key: RecentKey; block: number | null; ts: number | null }[] };

/** The 30-day history's comparison blocks behind 1W and 1M (null: the archive could not answer for that block). */
export type MonthAnchors = { w1: { block: number; ts: number } | null; m1: { block: number; ts: number } | null };

/**
 * Panel H body (browser): every subnet in one compact table at the density of Jesus's reference screener (32 px rows
 * on a desktop, small mono figures). Each numeric header is a sort button (aria-sort on its th; market cap, high to
 * low, first); below 1,024 px a "Sort by" select and a direction button sit above the table, where header buttons are
 * small targets. The Subnet cell is a button that opens the row's detail under it (one at a time, aria-expanded). Last
 * 7 days is a small line of the history's prices in the 1W cell's colour (weekSpark), not a sort column. The table fits a
 * window of about 1,420 px and up whole (1,440 does); narrower, it scrolls sideways inside its panel with the Subnet
 * column pinned and the box's right edge faded until the end is reached.
 * Below a 600 px panel (phones) it shows Cap #, Subnet, Price and one more column (data-phone: the sorted one when it is
 * a change, emission share, volume, Vol/Cap, liquidity or Root Prop, else 1D), so a change (the sorted one, or 1D) is
 * always on screen. 30 rows first, the rest with "Show all"; without JavaScript every row shows in the default order.
 * 1H, 4H, 1D, Vol 24h, Vol/Cap and Root Prop read n/a only when the server has no archive read for them at all, 1W, 1M
 * and Last 7 days only without the 30-day history: an old read still shows its numbers (the age of data never hides a
 * column). The change headers' hover titles name their comparison block and its time.
 * Live (lib/hub/live.ts): once the chain's live prices are from a newer block than the snapshot (`block`), each row's
 * Price, 1H to 1M, MCap and Vol/Cap follow them, measured from the server's own anchor prices; the rows keep the order
 * and Cap # of the page's last refresh (sorting the server's numbers), so no row moves under the reader's eyes.
 */
export default function ScreenerTable({
  items: served,
  block,
  monthT,
  weekFrom,
  recent,
  monthAnchors,
  histAsOf,
  daily,
}: {
  items: ScreenerItem[];
  /** The snapshot's block (live prices from a newer one move the numbers). */
  block: number;
  monthT: number[] | null;
  /** The 1W anchor block's index on monthT, where Last 7 days starts (null: that block has no sample). */
  weekFrom: number | null;
  recent: RecentInfo | null;
  /** The 1W and 1M comparison blocks (null: no history). */
  monthAnchors: MonthAnchors | null;
  histAsOf: number | null;
  /** The detail's TAO a day (null: the chain's snapshot is missing). */
  daily: Daily | null;
}) {
  const bt = useLiveChain();
  // the 1H, 4H and 1D anchors' times: a live price too far past one reads n/a for that change (lib/hub/live.ts)
  const anchorTs = useMemo(() => {
    const out: Partial<Record<RecentKey, number>> = {};
    if (recent) for (const a of recent.anchors) if (a.ts !== null) out[a.key] = a.ts;
    return out;
  }, [recent]);
  const items = useMemo(() => liveScreenerItems(served, block, bt, anchorTs), [served, block, bt, anchorTs]);
  // a column reads n/a only when its read is missing altogether
  const recentGone = recent === null;
  const monthGone = histAsOf === null;
  const gone = useMemo<ColKey[]>(() => [...(recentGone ? RECENT_COLS : []), ...(monthGone ? MONTH_COLS : [])], [recentGone, monthGone]);
  const [sort, setSort] = useState<ScreenerSort>(SCR_DEFAULT_SORT);
  const [all, setAll] = useState(false);
  // "Show top 30" at the foot of all the rows: once they fold away the button would sit far above the window (in the
  // Attention Cycle at 1,440), so it is brought back into view with the rows above it, keeping its focus on screen
  const toggleAll = (btn: HTMLButtonElement) => {
    setAll(!all);
    if (!all) return;
    requestAnimationFrame(() => {
      const r = btn.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) btn.scrollIntoView({ block: "end" });
    });
  };
  const [openId, setOpenId] = useState<number | null>(null);
  // the open detail row spans the columns on screen: spanning the phone's hidden ones too would add empty columns that
  // squeeze the Subnet column (it takes what is left); counted again when the sort or the panel's width changes them
  const tableRef = useRef<HTMLTableElement>(null);
  const [span, setSpan] = useState(SCR_COLUMNS.length + 1);
  useLayoutEffect(() => {
    const table = tableRef.current;
    if (openId === null || !table || !table.tHead) return;
    const head = table.tHead.rows[0];
    const count = () => setSpan([...head.cells].filter((c) => c.getClientRects().length > 0).length || SCR_COLUMNS.length + 1);
    count();
    const ro = new ResizeObserver(count);
    ro.observe(table.parentElement ?? table);
    return () => ro.disconnect();
  }, [openId, sort]);
  // the order is the server's numbers' (the last refresh), the values the live ones
  const order = useMemo(() => sortItems(served, sort.key, sort.dir, gone), [served, sort, gone]);
  const sorted = useMemo(() => inServerOrder(order, items), [order, items]);
  // the Last 7 days line: the history's prices, in the colour of the row's 1W cell (live with it)
  const sparks = useMemo(() => new Map(items.map((r) => [r.netuid, weekSpark(r.m, monthT, weekFrom, r.w1)])), [items, monthT, weekFrom]);
  const active = SCR_COLUMNS.find((c) => c.key === sort.key)!;
  const anchorTitle = (key: ColKey): string | undefined => {
    const a =
      key === "w1" || key === "m1"
        ? monthAnchors && !monthGone
          ? monthAnchors[key]
          : null
        : recent && !recentGone
          ? recent.anchors.find((x) => x.key === key)
          : undefined;
    return a && a.block !== null && a.ts !== null ? `vs block ${num(a.block)}, ${utcTime(a.ts)}` : undefined;
  };
  return (
    <div className={`scr more${all ? " open" : ""}`} data-phone={phoneColumn(sort.key)}>
      <div className="scr-tools">
        <label className="scr-sort">
          <span>Sort by</span>
          <select value={sort.key} onChange={(e) => setSort(firstSort(e.target.value as ColKey))}>
            {SCR_COLUMNS.map((c) => (
              <option key={c.key} value={c.key}>
                {c.option}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn-out scr-dir" onClick={() => setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }))}>
          <span className="sr-only">Sort direction: </span>
          {sortWords(sort.dir)}
        </button>
      </div>
      <div className="scr-wrap" role="region" aria-label="Subnet screener, scrolls sideways" tabIndex={0} onFocus={keepHeaderInView}>
        <table className="scr-x" ref={tableRef}>
          <caption className="sr-only">{`Bittensor subnets, sorted by ${active.option}, ${sortWords(sort.dir).toLowerCase()}`}</caption>
          <thead>
            <tr>
              {SCR_COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`scr-${c.key}`}
                  aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  <button type="button" onClick={() => setSort((s) => nextSort(s, c.key))} title={anchorTitle(c.key)}>
                    <span>{c.label}</span>
                    <span className={`caret ${sort.key === c.key ? `on ${sort.dir}` : c.first}`} aria-hidden="true" />
                  </button>
                </th>
              ))}
              <th scope="col" className="scr-spark">
                Last 7 days
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => {
              const open = openId === r.netuid;
              const more = i >= SCR_FIRST ? "r-more" : "";
              return (
                <Fragment key={r.netuid}>
                  <tr className={`${more}${open ? " scr-on" : ""}` || undefined}>
                    {SCR_COLUMNS.map((c) =>
                      c.key === "netuid" ? (
                        <th key={c.key} scope="row" className="scr-netuid">
                          <button
                            type="button"
                            className="scr-sub"
                            aria-expanded={open}
                            aria-controls={open ? `scr-d-${r.netuid}` : undefined}
                            onClick={() => setOpenId(open ? null : r.netuid)}
                          >
                            <ScreenerLogo netuid={r.netuid} name={r.name} logo={r.logo} />
                            <span className="scr-nm">
                              <span className="scr-name" title={r.name}>
                                {r.name}
                              </span>
                              <span className="scr-sn">{`SN${r.netuid}`}</span>
                            </span>
                          </button>
                        </th>
                      ) : (
                        <td key={c.key} className={`scr-${c.key}`}>
                          <Cell r={r} k={c.key} gone={gone} />
                        </td>
                      ),
                    )}
                    <td className="scr-spark">
                      <Spark s={monthGone ? null : (sparks.get(r.netuid) ?? null)} />
                    </td>
                  </tr>
                  {open ? (
                    <tr className={`scr-dr${more ? ` ${more}` : ""}`}>
                      <td colSpan={span}>
                        <SubnetDetail item={r} monthT={monthT} recentGone={recentGone} monthGone={monthGone} daily={daily} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {items.length > SCR_FIRST ? (
        <button type="button" className="btn-out more-btn" aria-expanded={all} onClick={(e) => toggleAll(e.currentTarget)}>
          {all ? `Show top ${SCR_FIRST}` : `Show all ${items.length} subnets`}
        </button>
      ) : null}
    </div>
  );
}

/** One number cell of a row, by column (the Subnet cell is the row's header, drawn above). */
function Cell({ r, k, gone }: { r: ScreenerItem; k: ColKey; gone: ColKey[] }) {
  switch (k) {
    case "rank":
      return <Val value={r.rank}>{r.rank === null ? "n/a" : String(r.rank)}</Val>;
    case "emissionShare":
      return r.emissionOn && r.started ? <Val value={r.emissionShare}>{emissionCell(r)}</Val> : <span className="scr-off">{emissionCell(r)}</span>;
    case "priceTao":
      return <Val value={r.priceTao}>{priceTau(r.priceTao)}</Val>;
    case "marketCapTao":
      return <Val value={r.marketCapTao}>{compact(r.marketCapTao)}</Val>;
    case "vol24h":
      return gone.includes(k) ? <span className="num na">n/a</span> : <Val value={r.vol24h}>{compactAmount(r.vol24h)}</Val>;
    case "volCap":
    case "rootProp":
      return gone.includes(k) ? <span className="num na">n/a</span> : <Val value={r[k]}>{sharePct(r[k])}</Val>;
    case "poolTao":
      return <Val value={r.poolTao}>{compact(r.poolTao)}</Val>;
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

/** The Last 7 days line (decorative beside 1W, which carries the number; its direction, the 1W cell's, is its name),
 * or the 1W cell's "new" or n/a. */
function Spark({ s }: { s: ReturnType<typeof weekSpark> }) {
  if (s === "new") return <span className="scr-new">new</span>;
  if (!s) return <span className="num na">n/a</span>;
  return (
    <svg className={`scr-spk ${s.dir}`} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} preserveAspectRatio="none" role="img" aria-label={SPARK_WORDS[s.dir]}>
      <path d={s.d} />
    </svg>
  );
}
const SPARK_WORDS = { up: "Up", down: "Down", flat: "Flat" } as const;

/** A change cell: signed percent, teal up and coral down, 0.00% muted (sign and colour, no triangle). */
function Change({ value }: { value: HistoryChange }) {
  const c = changeCell(value);
  if (c.dir === "na") return <span className="num na">n/a</span>;
  if (c.dir === "new") return <span className="scr-new">new</span>;
  return (
    <span className={`chg ${c.dir}`}>
      <data value={String(value)} className="num">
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

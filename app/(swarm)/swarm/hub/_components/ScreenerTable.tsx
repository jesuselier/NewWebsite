"use client";

import { Fragment, useMemo, useState, type FocusEvent } from "react";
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
  type ColKey,
  type ScreenerItem,
  type ScreenerSort,
} from "@/lib/hub/bittensorScreener";
import type { HistoryChange } from "@/lib/hub/btHistory";
import { compact, num, utcTime } from "@/lib/hub/format";
import { emissionCell, priceTau } from "@/lib/hub/screener";
import { isGone, useSourceState } from "./charts/useSourceState";
import { Val } from "./Num";
import ScreenerLogo from "./ScreenerLogo";
import SubnetDetail from "./SubnetDetail";

/** The 5-minute archive read behind 1H, 4H and 1D: its head block's time, and each anchor's block and time. */
export type RecentInfo = { asOf: number; head: number; anchors: { key: RecentKey; block: number | null; ts: number | null }[] };

const CHANGE_KEYS = ["h1", "h4", "d1", "w1", "m1"] as const;

/**
 * Panel H body (browser): every subnet in one table. Each numeric header is a sort button (aria-sort
 * on its th; market cap, high to low, first); below 1,024 px a "Sort by" select and a direction button sit above the
 * table, where header buttons are small targets. The Subnet cell is a button that opens the row's detail under it
 * (one at a time, aria-expanded). The table fits a 1,440 px window whole; narrower, it scrolls sideways inside its
 * panel with the Subnet column pinned. Below a 600 px panel (phones) it shows Cap #, Subnet, Price and one more
 * column (data-phone: the sorted one when it is a change or emission share, else 1D), so a change (the sorted one, or
 * 1D) is always on screen. 30 rows first, the rest with "Show all"; without JavaScript every row shows in
 * the default order. 1H, 4H and 1D read n/a once their archive read is missing or more than an hour old, 1W and 1M once
 * the 30-day history is (the same bands as the panels').
 */
export default function ScreenerTable({
  items,
  monthT,
  recent,
  histAsOf,
  renderedAt,
}: {
  items: ScreenerItem[];
  monthT: number[] | null;
  recent: RecentInfo | null;
  histAsOf: number | null;
  renderedAt: number;
}) {
  const recentGone = isGone(useSourceState("bittensor", recent ? recent.asOf : null, renderedAt));
  const monthGone = isGone(useSourceState("bthist", histAsOf, renderedAt));
  const gone = useMemo<ColKey[]>(() => [...(recentGone ? RECENT_COLS : []), ...(monthGone ? MONTH_COLS : [])], [recentGone, monthGone]);
  const [sort, setSort] = useState<ScreenerSort>(SCR_DEFAULT_SORT);
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const sorted = useMemo(() => sortItems(items, sort.key, sort.dir, gone), [items, sort, gone]);
  const active = SCR_COLUMNS.find((c) => c.key === sort.key)!;
  const anchorTitle = (key: ColKey): string | undefined => {
    const a = recent && !recentGone ? recent.anchors.find((x) => x.key === key) : undefined;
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
        <table className="scr-x">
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
                    <span className={`caret${sort.key === c.key ? ` on ${sort.dir}` : ""}`} aria-hidden="true" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => {
              const open = openId === r.netuid;
              const more = i >= SCR_FIRST ? "r-more" : "";
              return (
                <Fragment key={r.netuid}>
                  <tr className={`${more}${open ? " scr-on" : ""}` || undefined}>
                    <td className="scr-rank">
                      <Val value={r.rank}>{r.rank === null ? "n/a" : String(r.rank)}</Val>
                    </td>
                    <th scope="row" className="scr-netuid">
                      <button
                        type="button"
                        className="scr-sub"
                        aria-expanded={open}
                        aria-controls={open ? `scr-d-${r.netuid}` : undefined}
                        onClick={() => setOpenId(open ? null : r.netuid)}
                      >
                        <ScreenerLogo netuid={r.netuid} name={r.name} logo={r.logo} />
                        <span className="scr-sn">{`SN${r.netuid}`}</span>
                        <span className="scr-name" title={r.name}>
                          {r.name}
                        </span>
                      </button>
                    </th>
                    <td className="scr-priceTao">
                      <Val value={r.priceTao}>{priceTau(r.priceTao)}</Val>
                    </td>
                    <td className="scr-marketCapTao">
                      <Val value={r.marketCapTao}>{compact(r.marketCapTao)}</Val>
                    </td>
                    {CHANGE_KEYS.map((k) => (
                      <td key={k} className={`scr-${k}`}>
                        <Change value={gone.includes(k) ? null : r[k]} />
                      </td>
                    ))}
                    <td className="scr-emissionShare">
                      {r.emissionOn && r.started ? <Val value={r.emissionShare}>{emissionCell(r)}</Val> : <span className="scr-off">{emissionCell(r)}</span>}
                    </td>
                  </tr>
                  {open ? (
                    <tr className={`scr-dr${more ? ` ${more}` : ""}`}>
                      <td colSpan={SCR_COLUMNS.length}>
                        <SubnetDetail item={r} monthT={monthT} recentGone={recentGone} monthGone={monthGone} />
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
        <button type="button" className="btn-out more-btn" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? `Show top ${SCR_FIRST}` : `Show all ${items.length} subnets`}
        </button>
      ) : null}
    </div>
  );
}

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

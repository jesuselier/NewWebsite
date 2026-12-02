"use client";

import { Fragment, useMemo, useState, type FocusEvent, type ReactNode } from "react";
import { compact, num, protectionDays, sharePct, sig, usdPrice } from "@/lib/hub/format";
import { COLUMNS, DEFAULT_SORT, DEREG_LINE, HISTORY_KEYS, SCREENER_FIRST, SPARK_AFTER, dirLabel, sortRows, type ScreenerRow, type Sort, type SortKey } from "@/lib/hub/screener";
import { SubnetChange } from "./charts/SubnetText";
import { isGone, useSourceState } from "./charts/useSourceState";
import { Change, Val } from "./Num";

function firstDir(key: SortKey) {
  return COLUMNS.find((c) => c.key === key)!.first;
}

/**
 * Panel H body: every subnet in one table, sortable by any column (header buttons with aria-sort; a "Sort by" select
 * and a direction button on narrower screens, where header buttons are small targets). The SN and name columns stay
 * put while the numbers scroll sideways inside the panel. 30 rows first, all with the button; without JavaScript every
 * row shows, in the default order (market cap, high to low), and the sort controls are hidden.
 * The archive history adds 30D, 7D and a 30-day line (BUILD-SPEC 7.9); the three columns are left out while that
 * history is unavailable or too old (its own freshness band, `bthist`), never shown with old numbers.
 */
export default function Screener({
  rows,
  taoUsd,
  hist,
}: {
  rows: ScreenerRow[];
  taoUsd: number | null;
  /** When the archive history was read (null: none), and the page's render time, for its freshness. */
  hist: { asOf: number | null; renderedAt: number };
}) {
  const histState = useSourceState("bthist", hist.asOf, hist.renderedAt);
  const withHist = !isGone(histState);
  const columns = useMemo(() => (withHist ? COLUMNS : COLUMNS.filter((c) => !HISTORY_KEYS.includes(c.key))), [withHist]);
  const [picked, setSort] = useState<Sort>(DEFAULT_SORT);
  // a sort on a history column falls back to the default once those columns are gone
  const sort = columns.some((c) => c.key === picked.key) ? picked : DEFAULT_SORT;
  const [open, setOpen] = useState(false);
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.dir, taoUsd), [rows, sort, taoUsd]);
  const active = columns.find((c) => c.key === sort.key)!;
  const pick = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir(key) }));
  return (
    <div className={`scr more${open ? " open" : ""}${withHist ? " scr-h" : ""}`}>
      <div className="scr-tools">
        <label className="scr-sort">
          <span>Sort by</span>
          <select
            value={sort.key}
            onChange={(e) => {
              const key = e.target.value as SortKey;
              setSort({ key, dir: firstDir(key) });
            }}
          >
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn-out scr-dir"
          onClick={() => setSort((s) => ({ ...s, dir: s.dir === "asc" ? "desc" : "asc" }))}
        >
          <span className="sr-only">Sort direction: </span>
          {dirLabel(sort.key, sort.dir)}
        </button>
      </div>
      <p className="scr-hint">Scroll sideways for more columns</p>
      <div className="scr-wrap" role="region" aria-label="Subnet screener, scrolls sideways" tabIndex={0} onFocus={keepHeaderInView}>
        <table className={`scr-t${withHist ? " has-hist" : ""}`}>
          <caption className="sr-only">
            Bittensor subnets, sorted by {active.label}, {dirLabel(sort.key, sort.dir).toLowerCase()}
          </caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <Fragment key={c.key}>
                  <th
                    scope="col"
                    className={`k-${c.key}`}
                    aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  >
                    <button type="button" onClick={() => pick(c.key)}>
                      <span>{c.label}</span>
                      <span className={`caret${sort.key === c.key ? ` on ${sort.dir}` : ""}`} aria-hidden="true" />
                    </button>
                  </th>
                  {withHist && c.key === SPARK_AFTER ? (
                    <th scope="col" className="k-spark">
                      <span className="scr-th">30 days</span>
                    </th>
                  ) : null}
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => (
              <Row key={r.netuid} r={r} taoUsd={taoUsd} more={i >= SCREENER_FIRST} columns={columns} withHist={withHist} />
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > SCREENER_FIRST ? (
        <button type="button" className="btn-out more-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? `Show top ${SCREENER_FIRST}` : `Show all ${rows.length} subnets`}
        </button>
      ) : null}
    </div>
  );
}

/**
 * A sort button that gets keyboard focus is scrolled clear of the pinned SN and Name columns and of the region's right
 * edge (WCAG 2.4.11, focus not obscured). The pinned edge is measured on screen: offsetLeft of a sticky cell follows
 * the scroll.
 */
function keepHeaderInView(e: FocusEvent<HTMLDivElement>) {
  const th = (e.target as HTMLElement).closest("th");
  if (!th || !th.closest("thead") || th.matches(".k-netuid, .k-name")) return;
  const wrap = e.currentTarget;
  const pinned = wrap.querySelector("thead .k-name");
  if (!pinned) return;
  const left = pinned.getBoundingClientRect().right - wrap.getBoundingClientRect().left;
  const min = th.offsetLeft - left;
  const max = th.offsetLeft + th.offsetWidth - wrap.clientWidth;
  if (wrap.scrollLeft > min) wrap.scrollLeft = min;
  else if (wrap.scrollLeft < max) wrap.scrollLeft = max;
}

function Row({
  r,
  taoUsd,
  more,
  columns,
  withHist,
}: {
  r: ScreenerRow;
  taoUsd: number | null;
  more: boolean;
  columns: typeof COLUMNS;
  withHist: boolean;
}) {
  const usd = taoUsd && r.priceTao !== null ? Number((r.priceTao * taoUsd).toPrecision(6)) : null;
  const dereg = r.deregRank !== null && r.deregRank <= DEREG_LINE;
  // One cell per column, emitted in COLUMNS order, so the cells always sit under their headers.
  const cells: Record<SortKey, ReactNode> = {
    netuid: (
      <td className="k-netuid">
        <Val value={r.netuid}>{String(r.netuid)}</Val>
      </td>
    ),
    name: (
      <th scope="row" className="k-name" title={r.name}>
        {r.name}
      </th>
    ),
    marketCapTao: (
      <td className="k-marketCapTao">
        <Val value={r.marketCapTao}>{compact(r.marketCapTao)}</Val>
      </td>
    ),
    priceTao: (
      <td className="k-priceTao">
        <Val value={r.priceTao}>{sig(r.priceTao)}</Val>
      </td>
    ),
    priceUsd: (
      <td className="k-priceUsd">
        <Val value={usd}>{usdPrice(usd)}</Val>
      </td>
    ),
    poolTao: (
      <td className="k-poolTao">
        <Val value={r.poolTao}>{num(r.poolTao)}</Val>
      </td>
    ),
    emissionShare: (
      <td className="k-emissionShare">
        <Val value={r.emissionShare}>{sharePct(r.emissionShare)}</Val>
      </td>
    ),
    priceVsEma: (
      <td className="k-priceVsEma">
        <Change value={r.priceVsEma} />
      </td>
    ),
    flags: (
      <td className="k-flags">
        {dereg ? <span className="chip">{`Dereg line #${r.deregRank}`}</span> : null}
        {r.thinPool ? <span className="chip">Thin pool</span> : null}
        {!r.emissionOn ? <span className="chip">Emission off</span> : null}
        {!r.started ? <span className="chip chip-m">Not started</span> : null}
        {!dereg && !r.thinPool && r.emissionOn && r.started ? <span className="sr-only">None</span> : null}
      </td>
    ),
    ch30: (
      <td className="k-ch30">
        <SubnetChange value={r.ch30} />
      </td>
    ),
    ch7: (
      <td className="k-ch7">
        <SubnetChange value={r.ch7} />
      </td>
    ),
    protection: (
      <td className="k-protection">
        {r.protectedDaysLeft !== null ? (
          <span className="chip chip-m">
            <span aria-hidden="true">{`Protected · ${protectionDays(r.protectedDaysLeft)} d`}</span>
            <span className="sr-only">{`Protected, ${protectionDays(r.protectedDaysLeft)} days left`}</span>
          </span>
        ) : (
          <span className="sr-only">Not protected</span>
        )}
      </td>
    ),
  };
  return (
    <tr className={more ? "r-more" : undefined}>
      {columns.map((c) => (
        <Fragment key={c.key}>
          {cells[c.key]}
          {withHist && c.key === SPARK_AFTER ? (
            <td className="k-spark">
              {r.spark ? (
                <svg className="scr-spark" viewBox="0 0 96 26" aria-hidden="true" focusable="false">
                  <line className="z" x1="0" x2="96" y1={r.spark.z + 0.5} y2={r.spark.z + 0.5} />
                  {r.spark.d ? <path className="d" d={r.spark.d} /> : null}
                  {r.spark.u ? <path className="u" d={r.spark.u} /> : null}
                </svg>
              ) : (
                <span className="scr-new">{r.ch30 === "new" ? "new" : "n/a"}</span>
              )}
            </td>
          ) : null}
        </Fragment>
      ))}
    </tr>
  );
}

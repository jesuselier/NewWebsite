"use client";

import { Fragment, useMemo, useState, type FocusEvent, type ReactNode } from "react";
import { compact, daysLeft, num, sharePct, sig, usdPrice } from "@/lib/hub/format";
import { COLUMNS, DEFAULT_SORT, SCREENER_FIRST, dirLabel, sortRows, type ScreenerRow, type Sort, type SortKey } from "@/lib/hub/screener";
import { Change, Val } from "./Num";

function firstDir(key: SortKey) {
  return COLUMNS.find((c) => c.key === key)!.first;
}

/**
 * Panel H body: every subnet in one table, sortable by any column (header buttons with aria-sort; a "Sort by" select
 * and a direction button on narrower screens, where header buttons are small targets). The SN and name columns stay
 * put while the numbers scroll sideways inside the panel. 30 rows first, all with the button; without JavaScript every
 * row shows, in the default order (market cap, high to low), and the sort controls are hidden.
 */
export default function Screener({ rows, taoUsd }: { rows: ScreenerRow[]; taoUsd: number | null }) {
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const [open, setOpen] = useState(false);
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.dir, taoUsd), [rows, sort, taoUsd]);
  const active = COLUMNS.find((c) => c.key === sort.key)!;
  const pick = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir(key) }));
  return (
    <div className={`scr more${open ? " open" : ""}`}>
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
            {COLUMNS.map((c) => (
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
        <table className="scr-t">
          <caption className="sr-only">
            Bittensor subnets, sorted by {active.label}, {dirLabel(sort.key, sort.dir).toLowerCase()}
          </caption>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`k-${c.key}`}
                  aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  <button type="button" onClick={() => pick(c.key)}>
                    <span>{c.label}</span>
                    <span className={`caret${sort.key === c.key ? ` on ${sort.dir}` : ""}`} aria-hidden="true" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => (
              <Row key={r.netuid} r={r} taoUsd={taoUsd} more={i >= SCREENER_FIRST} />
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

function Row({ r, taoUsd, more }: { r: ScreenerRow; taoUsd: number | null; more: boolean }) {
  const usd = taoUsd && r.priceTao !== null ? Number((r.priceTao * taoUsd).toPrecision(6)) : null;
  const dereg = r.deregRank !== null && r.deregRank <= 5;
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
    protection: (
      <td className="k-protection">
        {r.protectedDaysLeft !== null ? (
          <span className="chip chip-m">
            <span aria-hidden="true">{`Protected · ${Math.max(1, Math.ceil(r.protectedDaysLeft))}d`}</span>
            <span className="sr-only">{`Protected, ${daysLeft(r.protectedDaysLeft)} left`}</span>
          </span>
        ) : (
          <span className="sr-only">Not protected</span>
        )}
      </td>
    ),
  };
  return (
    <tr className={more ? "r-more" : undefined}>
      {COLUMNS.map((c) => (
        <Fragment key={c.key}>{cells[c.key]}</Fragment>
      ))}
    </tr>
  );
}

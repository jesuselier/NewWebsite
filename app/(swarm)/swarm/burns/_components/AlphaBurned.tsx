"use client";

import { useMemo } from "react";
import { alphaDay, alphaToday, dayLabel, headAlphaRows, midnightOf, tau, utcDate, type AlphaRow, type BurnsHead, type HeadSubnet } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import ScreenerLogo from "../../hub/_components/ScreenerLogo";
import { useBurns, type AlphaNow, type PoolsNow } from "./burnsStore";
import { Tile } from "./Tiles";

const TOP = 10;

/**
 * The subnets as the newest reads have them: the head entry's, with each pool's TAO from the newest pools read and each
 * SubnetAlphaIn and AlphaBurned from the alpha read, when the browser has them (the price of alpha is SubnetTAO over
 * SubnetAlphaIn).
 */
function subnetsNow(head: BurnsHead, pools: PoolsNow, alpha: AlphaNow | null): HeadSubnet[] {
  if (!alpha) return head.subnets;
  return head.subnets.map((s) => {
    const a = alpha.rows.get(s[0]);
    const tao = pools.tao.get(s[0]);
    return [s[0], s[1], tao !== undefined ? tao.toString() : s[2], a ? a.alphaIn.toString() : s[3], a ? a.burned.toString() : s[4], s[5], s[6]] as const;
  });
}

/**
 * Alpha burned (from the research): each subnet's AlphaAssets.AlphaBurned over the newest full UTC day (the burn UID's
 * incentive, add_stake_burn buybacks, burn_alpha), valued in TAO at the pool's price now; today so far from the newest
 * alpha read. A subnet registered inside the day and a fall in the counter are left out (lib/hub/burns.ts alphaDeltas).
 * The browser reads the alpha only while this panel is within a screen of the view (BurnsClient).
 */
export default function AlphaBurned() {
  const head = useBurns((s) => s.init.head);
  const days = useBurns((s) => s.days);
  const pools = useBurns((s) => s.pools);
  const alpha = useBurns((s) => s.alpha);
  const rest = useBurns((s) => s.rest);
  const on = useBurns((s) => s.on);
  const view = useMemo(() => {
    const subnets = subnetsNow(head, pools, alpha);
    const now = { subnets };
    const day = alphaDay(days, now);
    if (!day) return null;
    const nowRows: AlphaRow[] = alpha ? subnets.map((s) => [s[0], s[1], s[4]] as const) : headAlphaRows(head);
    // the alpha read's date, or the head entry's before it (the read runs once the panel is near)
    const todayDate = utcDate(alpha ? alpha.ts : head.ts);
    const today = alphaToday(days, todayDate, nowRows, now);
    // "Today" only when the alpha is the chain's day now, in the browser: the server's HTML (read the next day too)
    // and the head's alpha after a UTC midnight name their date
    const todayK = on && todayDate === utcDate(rest.ts) ? "Today so far in τ" : `${dayLabel(midnightOf(todayDate))} so far in τ`;
    // The alpha rows are read at each UTC day's own first block (2026-12-16's too, before the counter's start), so the
    // day is whole even where the TAO rows start later.
    const label = `${dayLabel(midnightOf(day.date))}, UTC`;
    const max = day.rows.reduce((m, r) => Math.max(m, r.tao ?? 0), 0);
    return { day, today, todayK, label, max };
  }, [head, days, pools, alpha, rest, on]);
  if (!view) return null;
  const { day, today, todayK, label, max } = view;
  const top = day.rows.slice(0, TOP);
  return (
    <section className="panel full bs-alpha" aria-labelledby="burns-alpha">
      <header className="p-head">
        <h2 className="p-title" id="burns-alpha">
          Alpha burned
        </h2>
        <p className="p-meta">
          <span>{label}</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <dl className="tiles bs-t3">
            <Tile k="In τ at today's prices" v={tau(day.tao, 2)} u="τ" />
            <Tile k="Subnets burning" v={String(day.subnets)} />
            {today ? <Tile k={todayK} v={tau(today.tao, 2)} u="τ" /> : null}
          </dl>
          {top.length ? (
            <>
              <div className="sn-hd sn-hd-a" aria-hidden="true">
                <span />
                <span>Subnet</span>
                <span>Burned</span>
                <span>α burned</span>
                <span>In τ now</span>
              </div>
              <ol className="sn-list sn-a">
                {top.map((r) => (
                  <li key={r.netuid} className="sn-row">
                    <span className="sn-lg">
                      <ScreenerLogo netuid={r.netuid} name={r.name} logo={r.logoV || null} />
                    </span>
                    <span className="sn-name">
                      <span className="sn-nm">{r.name}</span>
                      <span className="sn-id">SN{r.netuid}</span>
                    </span>
                    {/* the share bar, as Pool tax by subnet's: by the TAO value, the largest full */}
                    <span className="sn-track" aria-hidden="true">
                      <i className="sn-fill" style={{ transform: `scaleX(${Math.max(0.004, max > 0 ? (r.tao ?? 0) / max : 0).toFixed(4)})` }} />
                    </span>
                    <span className="sn-v">
                      {tau(r.alpha, 0)} <span className="sn-u">α</span>
                    </span>
                    <span className="sn-v">{r.tao !== null ? <>{tau(r.tao, 2)} <span className="sn-u">τ</span></> : null}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {/* the header's How icon comes before the All table's button in the focus order, as on screen */}
          <div className="c-more">
            <HowTo
              items={[
                { term: "α burned", text: "AlphaAssets.AlphaBurned at the next UTC day's first block less at this day's: the burn UID's incentive, add_stake_burn buybacks and burn_alpha." },
                { term: "In τ now", text: "The alpha at the pool's price now: SubnetTAO over SubnetAlphaIn." },
                { term: "Left out", text: "A subnet registered inside the day, and a counter that fell." },
                { term: "So far", text: "From the day's first block to the newest alpha read." },
                { term: "Bars", text: "Each subnet's TAO value, the largest full." },
                { term: "Not TAO", text: "Alpha burned is not part of TotalTaoBurned." },
              ]}
            />
          {day.rows.length > TOP ? (
            <details className="bs-more">
              <summary>{`All ${day.rows.length} subnets`}</summary>
              <div className="bs-all-wrap" role="region" aria-label="Alpha burned by subnet, every subnet" tabIndex={0}>
                <table className="bs-all bs-all-a">
                  <caption className="sr-only">Alpha burned by subnet over the day, and its value in TAO now</caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Subnet</th>
                      <th scope="col">α burned</th>
                      <th scope="col">In τ now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {day.rows.map((r, i) => (
                      <tr key={r.netuid}>
                        <td>{i + 1}</td>
                        <th scope="row">
                          {r.name} <span className="sn-id">SN{r.netuid}</span>
                        </th>
                        <td>{tau(r.alpha, 2)}</td>
                        <td>{r.tao !== null ? tau(r.tao, 4) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { stamp, taoOf, tau } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import Seg from "../../hub/_components/charts/Seg";
import ScreenerLogo from "../../hub/_components/ScreenerLogo";
import AlphaBurned, { useAlphaDay } from "./AlphaBurned";
import { aDayNow, taxSince, useBurns } from "./burnsStore";

const TOP = 8;
const ZERO = BigInt(0);

type Row = { netuid: number; name: string; logoV: string; since: number; aDay: number; pool: number };

/** Each pool's tax since the tax began, largest first; none before the tax. */
function useTaxRows(): Row[] {
  const init = useBurns((s) => s.init);
  const segs = useBurns((s) => s.segs);
  const pools = useBurns((s) => s.pools);
  const rest = useBurns((s) => s.rest);
  const rows = useMemo<Row[]>(() => {
    if (!init.poolTax) return [];
    // to the block the burned total is at (Sources does the same), so the rows add up to its pool tax
    const by = taxSince(init, segs, pools, rest.block).by;
    return init.head.subnets
      .filter((s) => s[0] !== 0)
      .map((s) => ({
        netuid: s[0],
        name: s[5],
        logoV: s[6],
        since: taoOf(by.get(s[0]) ?? ZERO),
        aDay: taoOf(aDayNow(pools, s[0])),
        pool: taoOf(pools.tao.get(s[0]) ?? BigInt(s[2])),
      }))
      .sort((a, b) => b.since - a.since || a.netuid - b.netuid);
  }, [init, segs, pools, rest]);
  return rows;
}

/**
 * The pool liquidity tax by subnet (Ember's ranked list, a graft, in place of Inferno's treemap): each subnet's pool tax
 * since the tax began, the server's figure to the head entry carried to the newest block with the pools the browser
 * reads (burnsStore.ts taxSince), and its day at the pool now. The top 8 with the subnet's logo (our logo route) and an
 * ember bar; every subnet in the closed table under them. Works without JavaScript and on phones.
 */
function TaxPane({ rows, since }: { rows: Row[]; since: number }) {
  const top = rows.slice(0, TOP);
  const max = Math.max(top[0].since, 1e-9);
  return (
    <>
      <p className="p-meta bs-when">
        <span>{`Since ${stamp(since)}`}</span>
      </p>
      <div className="sn-hd" aria-hidden="true">
        <span />
        <span>Subnet</span>
        <span />
        <span>Burned</span>
        <span>A day now</span>
      </div>
      <ol className="sn-list">
        {top.map((r, i) => (
          <li key={r.netuid} className="sn-row" style={{ "--i": i } as CSSProperties}>
            <span className="sn-lg">
              <ScreenerLogo netuid={r.netuid} name={r.name} logo={r.logoV || null} />
            </span>
            <span className="sn-name">
              <span className="sn-nm">{r.name}</span>
              <span className="sn-id">SN{r.netuid}</span>
            </span>
            <span className="sn-track" aria-hidden="true">
              <i className="sn-fill" style={{ transform: `scaleX(${Math.max(0.004, r.since / max).toFixed(4)})` }} />
            </span>
            <span className="sn-v">
              <span className="sr-only">Since the start: </span>
              {tau(r.since, 2)} <span className="sn-u">τ</span>
            </span>
            <span className="sn-p">
              <span className="sr-only">A day now: </span>
              {tau(r.aDay, 1)} <span className="sn-u">τ</span>
            </span>
          </li>
        ))}
      </ol>
      {/* the header's How icon comes before the All table's button in the focus order, as on screen */}
      <div className="c-more">
        <HowTo
          items={[
            { term: "Burned", text: "The pool liquidity tax taken from the subnet's pool since the tax's first block, modelled from its pool's TAO at the tax's start, at blocks 7,200 apart after it, and at the newest read." },
            { term: "A day now", text: "The tax on the pool as it is now, times 7,200 blocks." },
            { term: "Pool", text: "SubnetTAO: the TAO in the subnet's pool." },
            { term: "Logos and names", text: "From each subnet's identity on chain." },
          ]}
        />
      <details className="bs-more">
        <summary>{`All ${rows.length} subnets`}</summary>
        <div className="bs-all-wrap" role="region" aria-label="Pool liquidity tax by subnet, every pool" tabIndex={0}>
          <table className="bs-all">
            <caption className="sr-only">Pool liquidity tax by subnet since the tax began, a day at the pool now, and the pool, in TAO</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Subnet</th>
                <th scope="col">Since τ</th>
                <th scope="col">A day now τ</th>
                <th scope="col">Pool τ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.netuid}>
                  <td>{i + 1}</td>
                  <th scope="row">
                    {r.name} <span className="sn-id">SN{r.netuid}</span>
                  </th>
                  <td>{tau(r.since, 4)}</td>
                  <td>{tau(r.aDay, 2)}</td>
                  <td>{tau(r.pool, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      </div>
    </>
  );
}

type View = "tax" | "alpha";

/**
 * Burned by subnet: the pool liquidity tax and the alpha burned, one panel with a switch (two panels until Dec 22, 2026).
 * Both lists are in the server's HTML; the one not chosen is hidden, and without JavaScript both show, each under its
 * name, with no switch (burns.css .bs-pane). The alpha is read from the chain only while its list shows (BurnsClient).
 */
export default function BySubnet() {
  const taxFrom = useBurns((s) => s.init.poolTax?.from.ts ?? null);
  const rows = useTaxRows();
  const alpha = useAlphaDay();
  const [view, setView] = useState<View>("tax");
  const tax = taxFrom !== null && rows.length > 0;
  if (!tax && !alpha) return null;
  const shown: View = !tax ? "alpha" : !alpha ? "tax" : view;
  return (
    <section className="panel full bs-sub" aria-labelledby="burns-subnets">
      <header className="p-head">
        <h2 className="p-title" id="burns-subnets">
          Burned by subnet
        </h2>
        {tax && alpha ? (
          <div className="bs-sw js-only">
            <Seg
              label="What was burned"
              options={[
                { value: "tax", label: "Pool tax" },
                { value: "alpha", label: "Alpha" },
              ]}
              value={shown}
              onChange={setView}
            />
          </div>
        ) : null}
      </header>
      <div className="p-body">
        <div className="c-body">
          {tax ? (
            <div className="bs-pane" data-off={shown !== "tax" || undefined}>
              <h3 className="bs-pane-t no-js">Pool liquidity tax</h3>
              <TaxPane rows={rows} since={taxFrom} />
            </div>
          ) : null}
          {alpha ? (
            <div className="bs-pane bs-alpha" data-off={shown !== "alpha" || undefined}>
              <h3 className="bs-pane-t no-js">Alpha burned</h3>
              <AlphaBurned view={alpha} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

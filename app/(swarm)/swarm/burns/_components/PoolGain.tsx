"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { BLOCKS_A_DAY, tau, taoOf } from "@/lib/hub/burns";
import { taxFractionQ64 } from "@/lib/hub/burnsLive";
import { liquidityOf, poolWords } from "@/lib/hub/poolLiquidity";
import HowTo from "../../hub/_components/charts/HowTo";
import Seg from "../../hub/_components/charts/Seg";
import ScreenerLogo from "../../hub/_components/ScreenerLogo";
import { useBurns } from "./burnsStore";
import { Tile } from "./Tiles";

const TOP = 8;
const UP = "var(--b-gain)";
const DOWN = "var(--b-pool)";

type Row = { netuid: number; name: string; logoV: string; emitted: number; taxed: number; net: number; year: number };

/** Every taxed pool's TAO a day, in and out, the biggest loss first; none while what emissions put in is not known. */
function useGain(): Row[] {
  const subnets = useBurns((s) => s.init.head.subnets);
  const pools = useBurns((s) => s.pools);
  const emitted = useBurns((s) => s.emitted);
  return useMemo<Row[]>(() => {
    if (!emitted || !(pools.bps > 0)) return [];
    const aDay = (Number(taxFractionQ64(pools.bps)) / 2 ** 64) * BLOCKS_A_DAY;
    return subnets
      .flatMap((s): Row[] => {
        const l = s[0] === 0 ? null : liquidityOf(taoOf(pools.tao.get(s[0]) ?? s[2]), taoOf(emitted.get(s[0]) ?? 0) * BLOCKS_A_DAY, aDay);
        return l ? [{ netuid: s[0], name: s[5], logoV: s[6], emitted: l.emitted, taxed: l.taxed, net: l.emitted - l.taxed, year: l.year }] : [];
      })
      .sort((a, b) => a.net - b.net || a.netuid - b.netuid);
  }, [subnets, pools, emitted]);
}

const signed = (x: number, places: number) => `${x < 0 ? "-" : "+"}${tau(Math.abs(x), places)}`;

function List({ rows, up }: { rows: Row[]; up: boolean }) {
  const max = Math.max(...rows.map((r) => Math.abs(r.net)), 1e-9);
  return (
    <>
      <div className="sn-hd" aria-hidden="true">
        <span />
        <span>Subnet</span>
        <span />
        <span>A day</span>
        <span>A year</span>
      </div>
      <ol className="sn-list">
        {rows.slice(0, TOP).map((r, i) => (
          <li key={r.netuid} className="sn-row" style={{ "--i": i } as CSSProperties}>
            <span className="sn-lg">
              <ScreenerLogo netuid={r.netuid} name={r.name} logo={r.logoV || null} />
            </span>
            <span className="sn-name">
              <span className="sn-nm">{r.name}</span>
              <span className="sn-id">SN{r.netuid}</span>
            </span>
            <span className="sn-track" aria-hidden="true">
              <i className={up ? "sn-fill bs-up" : "sn-fill"} style={{ transform: `scaleX(${Math.max(0.004, Math.abs(r.net) / max).toFixed(4)})` }} />
            </span>
            <span className="sn-v">
              {signed(r.net, 1)} <span className="sn-u">τ<span className="bs-day"> a day</span></span>
            </span>
            <span className="sn-p">
              <span className="sr-only">A year: </span>
              {poolWords(r.year)}
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

type View = "down" | "up";

/**
 * Pools gaining or losing (Dec 28, 2026, Jesus: "Leaking liquidity from the pool tax is also a good data point / If it's
 * gaining or losing against emissions", then "Maybe throw that in the burn page"): how many pools get more TAO from
 * emissions than the pool tax burns, and the eight that lose or gain the most. In the server's HTML from the head entry;
 * the browser moves it with the pools and its own read of the emissions (burnsStore.ts gainNear). Without JavaScript both
 * lists show, each under its name.
 */
export default function PoolGain() {
  const rows = useGain();
  const [view, setView] = useState<View>("down");
  if (!rows.length) return null;
  const down = rows.filter((r) => r.net < 0);
  const up = rows.filter((r) => r.net >= 0).reverse();
  const sum = (list: Row[]) => list.reduce((s, r) => s + r.net, 0);
  const shown: View = !down.length ? "up" : !up.length ? "down" : view;
  const share = down.length / rows.length;
  return (
    <section className="panel full bs-gain" aria-labelledby="burns-gain">
      <header className="p-head">
        <h2 className="p-title" id="burns-gain">
          Pools gaining or losing
        </h2>
        <p className="p-meta">
          <span>Emissions against the pool tax</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <dl className="tiles bs-t2">
            <Tile k="Losing TAO" dot={DOWN} v={down.length} u="pools" s={`${signed(sum(down), 0)} τ a day`} />
            <Tile k="Gaining TAO" dot={UP} v={up.length} u="pools" s={`${signed(sum(up), 0)} τ a day`} />
          </dl>
          {/* the tiles' dots are the bar's key */}
          <div className="split">
            <div className="split-bar" role="img" aria-label={`${down.length} pools losing, ${up.length} gaining`}>
              <span style={{ flexGrow: share, background: DOWN }} />
              <span style={{ flexGrow: 1 - share, background: UP }} />
            </div>
          </div>
          {down.length && up.length ? (
            <div className="bs-gs js-only">
              <Seg
                label="Which pools"
                options={[
                  { value: "down", label: "Losing most" },
                  { value: "up", label: "Gaining most" },
                ]}
                value={shown}
                onChange={setView}
              />
            </div>
          ) : null}
          {down.length ? (
            <div className="bs-pane" data-off={shown !== "down" || undefined}>
              <h3 className="bs-pane-t no-js">Losing most</h3>
              <List rows={down} up={false} />
            </div>
          ) : null}
          {up.length ? (
            <div className="bs-pane" data-off={shown !== "up" || undefined}>
              <h3 className="bs-pane-t no-js">Gaining most</h3>
              <List rows={up} up />
            </div>
          ) : null}
          <div className="c-more">
            <HowTo
              items={[
                { term: "A day", text: "TAO that emissions put in the pool, minus TAO the pool liquidity tax burns from it, at the newest block's pace, times 7,200 blocks." },
                { term: "A year", text: "How much bigger or smaller the pool would be after a year at this pace. With no emissions at all, the tax alone takes 18%." },
                { term: "Emissions", text: "SubnetTaoInEmission plus SubnetExcessTao, which the chain spends on the subnet's token, so it lands in the same pool." },
                { term: "Not in it", text: "People's own trades, which also move TAO in and out of a pool." },
              ]}
            />
            <details className="bs-more">
              <summary>{`All ${rows.length} subnets`}</summary>
              <div className="bs-all-wrap" role="region" aria-label="Emissions against the pool tax, every pool" tabIndex={0}>
                <table className="bs-all bs-all-g">
                  <caption className="sr-only">TAO a day that emissions put in each pool, that the pool tax burns, and the pool a year from now</caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Subnet</th>
                      <th scope="col">In a day τ</th>
                      <th scope="col">Taxed a day τ</th>
                      <th scope="col">A year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={r.netuid}>
                        <td>{i + 1}</td>
                        <th scope="row">
                          {r.name} <span className="sn-id">SN{r.netuid}</span>
                        </th>
                        <td>{tau(r.emitted, 2)}</td>
                        <td>{tau(r.taxed, 2)}</td>
                        <td>{poolWords(r.year)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        </div>
      </div>
    </section>
  );
}

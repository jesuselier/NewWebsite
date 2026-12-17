"use client";

import { useMemo } from "react";
import { blockText, clock, dayLabel, poolTaxFacts, rateText, type HeadSubnet } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import { useBurns } from "./burnsStore";
import { Tile, compactTao } from "./Tiles";

/**
 * The pool tax (runtime 508): its rate (PoolLiquidityTaxBps, as the chain reads it now), the pools it takes from (non-root
 * pools above the 1e6 rao floor) and their TAO (from the newest pools read), its first taxed block and when it started.
 */
export default function PoolTax() {
  const head = useBurns((s) => s.init.head);
  const poolTax = useBurns((s) => s.init.poolTax);
  const pools = useBurns((s) => s.pools);
  const facts = useMemo(() => {
    const subnets: HeadSubnet[] = [...pools.tao].map(([n, t]) => [n, null, t.toString(), "0", "0", "", ""] as const);
    return poolTaxFacts({ subnets, bps: pools.bps, block: Math.max(head.block, pools.block) });
  }, [pools, head.block]);
  return (
    <section className="panel half" aria-labelledby="burns-tax">
      <header className="p-head">
        <h2 className="p-title" id="burns-tax">
          Pool tax
        </h2>
        <p className="p-meta">
          <span>Runtime 508</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <dl className="tiles bs-t3">
            <Tile k="Rate" v={rateText(facts.bps).replace(" a year", "")} u="a year" />
            <Tile k="Pools taxed" v={String(facts.pools)} />
            <Tile k="TAO in pools" v={compactTao(facts.poolTao)} u="τ" />
            {facts.firstBlock !== null ? <Tile k="First block" v={blockText(facts.firstBlock)} /> : null}
            {poolTax ? <Tile k="Started" v={dayLabel(poolTax.from.ts)} s={`${clock(poolTax.from.ts)} UTC`} /> : null}
          </dl>
          <div className="c-more">
            <HowTo
              items={[
                { term: "Rate", text: "PoolLiquidityTaxBps: basis points of each pool's TAO a year, burned a little each block." },
                { term: "Pools taxed", text: "Non-root pools holding more than 1,000,000 rao of TAO." },
                { term: "TAO in pools", text: "SubnetTAO summed over the non-root subnets." },
                { term: "First block", text: "The first block the tax was taken in." },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useMemo } from "react";
import { POOL_TAX_FIRST, blockText, poolTaxFacts, rateText, stamp, type HeadSubnet } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import { useBurns } from "./burnsStore";
import { Tile, compactTao } from "./Tiles";

/**
 * The pool liquidity tax (runtime 508; titled by the chain's own name since Dec 18, 2026, the words people search): its
 * rate (PoolLiquidityTaxBps, as the chain reads it now), the pools it takes from (non-root pools above the 1e6 rao
 * floor) and their TAO (from the newest pools read), its first taxed block and when it started.
 */
export default function PoolTax() {
  const head = useBurns((s) => s.init.head);
  const pools = useBurns((s) => s.pools);
  const facts = useMemo(() => {
    const subnets: HeadSubnet[] = [...pools.tao].map(([n, t]) => [n, null, t.toString(), "0", "0", "", ""] as const);
    return poolTaxFacts({ subnets, bps: pools.bps, block: Math.max(head.block, pools.block) });
  }, [pools, head.block]);
  return (
    <section className="panel half" aria-labelledby="burns-tax">
      <header className="p-head">
        <h2 className="p-title" id="burns-tax">
          Pool liquidity tax
        </h2>
        <p className="p-meta">
          <span>Runtime 508</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          {/* four tiles, two by two: the first block and when it was are one tile */}
          <dl className="tiles bs-t2">
            <Tile k="Rate" v={rateText(facts.bps).replace(" a year", "")} u="a year" />
            <Tile k="Pools taxed" v={String(facts.pools)} />
            <Tile k="TAO in pools" v={compactTao(facts.poolTao)} u="τ" />
            {facts.firstBlock !== null ? (
              <Tile k="First block" v={blockText(facts.firstBlock)} s={facts.firstBlock === POOL_TAX_FIRST.block ? stamp(POOL_TAX_FIRST.ts) : undefined} />
            ) : null}
          </dl>
          <div className="c-more">
            <HowTo
              items={[
                { term: "Rate", text: "PoolLiquidityTaxBps: basis points of each pool's TAO a year, burned a little each block." },
                { term: "Pools taxed", text: "Non-root pools holding more than 1,000,000 rao of TAO." },
                { term: "TAO in pools", text: "SubnetTAO summed over the non-root subnets." },
                { term: "First block", text: "The first block the tax was taken in, and its UTC time." },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useMemo } from "react";
import { COUNTER_START, POOL_TAX_FIRST, blockText, pct, poolTaxFacts, rateText, sources, stamp, taoOf, tau, tau4, type HeadSubnet } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import { taxSince, useBurns } from "./burnsStore";
import { Tile, compactTao } from "./Tiles";

const POOL = "var(--b-pool)";
const OTHER = "var(--b-other)";

/**
 * TotalTaoBurned since the counter's start split into the pool tax (the model, carried to the newest block) and the
 * rest, with their shares; null before the pool tax.
 */
function useSplit(): ReturnType<typeof sources> | null {
  const init = useBurns((s) => s.init);
  const segs = useBurns((s) => s.segs);
  const pools = useBurns((s) => s.pools);
  const rest = useBurns((s) => s.rest);
  return useMemo(() => {
    if (!init.poolTax) return null;
    // the pool tax to the block the burned total is at, so Other (the total less the tax) never dips when the pools
    // read is newer than the counters
    const tax = taxSince(init, segs, pools, rest.block).total;
    return sources(rest.burned, tax, rest.block);
  }, [init, segs, pools, rest]);
}

/**
 * Where it comes from: the split (useSplit), each part with its share, the tax on the next block (exact from the pools
 * read) and the other burns' average a block (Ember's sublines, a graft); a Recycled tile only when TotalTaoRecycled is
 * above 0; the two-colour split bar; and the pool liquidity tax's facts in one line (its own panel until Dec 22, 2026):
 * its rate (PoolLiquidityTaxBps, as the chain reads it now), the pools it takes from (non-root pools above the 1e6 rao
 * floor) and their TAO (from the newest pools read).
 */
export default function Sources() {
  const head = useBurns((s) => s.init.head);
  const pools = useBurns((s) => s.pools);
  const recycled = useBurns((s) => s.recycled);
  const split = useSplit();
  const facts = useMemo(() => {
    const subnets: HeadSubnet[] = [...pools.tao].map(([n, t]) => [n, null, t.toString(), "0", "0", "", ""] as const);
    return poolTaxFacts({ subnets, bps: pools.bps, block: Math.max(head.block, pools.block) });
  }, [pools, head.block]);
  if (!split) return null;
  const taxShare = split.taxShare ?? 0;
  return (
    <section className="panel full" aria-labelledby="burns-sources">
      <header className="p-head">
        <h2 className="p-title" id="burns-sources">
          Where it comes from
        </h2>
        <p className="p-meta">
          <span>{`Since ${stamp(COUNTER_START.ts)}`}</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <dl className="tiles bs-t2">
            <Tile k="Pool tax" dot={POOL} v={tau(split.tax, 1)} u="τ" chip={split.taxShare !== null ? pct(split.taxShare) : undefined} s={`${tau4(taoOf(pools.tax))} τ a block now`} />
            <Tile
              k="Other burns"
              dot={OTHER}
              v={tau(split.other, 1)}
              u="τ"
              chip={split.otherShare !== null ? pct(split.otherShare) : undefined}
              s={split.otherPerBlock !== null ? `${tau(split.otherPerBlock, 4)} τ a block on average` : undefined}
            />
            {recycled > BigInt(0) ? <Tile k="Recycled" v={tau(taoOf(recycled), 2)} u="τ" /> : null}
          </dl>
          {/* the tiles' dots are the bar's key */}
          <div className="split">
            <div className="split-bar" role="img" aria-label={`Pool tax ${pct(taxShare)}, other burns ${pct(1 - taxShare)}`}>
              <span style={{ flexGrow: taxShare, background: POOL }} />
              <span style={{ flexGrow: 1 - taxShare, background: OTHER }} />
            </div>
          </div>
          <p className="bs-facts">
            <span>
              Pool liquidity tax <b className="num">{rateText(facts.bps)}</b>
            </span>
            <span>
              Pools taxed <b className="num">{facts.pools}</b>
            </span>
            <span>
              TAO in pools <b className="num">{compactTao(facts.poolTao)} τ</b>
            </span>
          </p>
          <div className="c-more">
            <HowTo
              items={[
                { term: "Pool tax", text: "The pool liquidity tax since its first block, modelled from each pool's TAO; a block now is the next block's tax on the pools as read." },
                { term: "Other burns", text: "TotalTaoBurned since the counter's start less the pool tax: fees and tips, EVM base fees, Lending interest and squeeze burns, root registration, key swaps, dust." },
                { term: "A block on average", text: "Other burns over the blocks since the counter's start." },
                { term: "Tax rate", text: "PoolLiquidityTaxBps: basis points of each pool's TAO a year, burned a little each block." },
                { term: "Pools taxed", text: "Non-root pools holding more than 1,000,000 rao of TAO." },
                { term: "TAO in pools", text: "SubnetTAO summed over the non-root subnets." },
                { term: "First taxed block", text: `${blockText(POOL_TAX_FIRST.block)}, ${stamp(POOL_TAX_FIRST.ts)}.` },
                { term: "Recycled", text: "TotalTaoRecycled: shown only when it is above 0." },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

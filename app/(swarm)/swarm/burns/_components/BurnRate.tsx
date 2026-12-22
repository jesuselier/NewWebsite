"use client";

import { useMemo } from "react";
import { pct, rateWindow, tau, tau4, usd, windowLabel } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import { atOf, useBurns } from "./burnsStore";
import { Tile, compactTao, compactUsd } from "./Tiles";

/**
 * Burn rate over the rate window (lib/hub/burns.ts rateWindow: from the newest stored row at least a day of blocks back,
 * else the counter's start): the share of the new TAO that is burned, as a sentence and as one bar (burned against what
 * stays in supply), then the burn as a block, an hour, a day and a year at this rate (τ, and $ once the browser has the
 * price).
 */
export default function BurnRate() {
  const rest = useBurns((s) => s.rest);
  const days = useBurns((s) => s.days);
  const price = useBurns((s) => s.price);
  const r = useMemo(() => rateWindow(days.rows, atOf(rest)), [days, rest]);
  if (!r) return null;
  const burnShare = r.mintedADay > 0 ? Math.min(1, Math.max(0, r.aDay / r.mintedADay)) : null;
  const dollars = (t: number) => (price ? usd(t * price) : "");
  return (
    <section className="panel full" aria-labelledby="burns-rate">
      <header className="p-head">
        <h2 className="p-title" id="burns-rate">
          Burn rate
        </h2>
        <p className="p-meta">
          <span>{windowLabel(r)}</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          {burnShare !== null ? (
            <>
              <p className="br-lead">
                <b>{pct(burnShare)}</b> of the new TAO made each day is burned
              </p>
              <div className="split">
                <div className="split-bar" role="img" aria-label={`Of the TAO made a day, ${pct(burnShare)} burned and ${pct(1 - burnShare)} added to supply`}>
                  <span className="seg-burn" style={{ flexGrow: burnShare }} />
                  <span className="seg-net" style={{ flexGrow: 1 - burnShare }} />
                </div>
                <p className="split-k">
                  <span>
                    <i className="sw seg-burn" aria-hidden="true" />
                    Burned
                  </span>
                  <span>
                    <i className="sw seg-net" aria-hidden="true" />
                    Added to supply <b className="num">{tau(r.netNewADay, 0)} τ</b>
                  </span>
                </p>
              </div>
            </>
          ) : null}
          <dl className="tiles bs-t4">
            <Tile k="A block" v={tau4(r.perBlock)} u="τ" s={dollars(r.perBlock)} usd />
            <Tile k="An hour" v={tau(r.anHour, 1)} u="τ" s={dollars(r.anHour)} usd />
            <Tile k="A day" v={tau(r.aDay, 0)} u="τ" s={dollars(r.aDay)} usd />
            <Tile k="A year at this rate" v={compactTao(r.aYear)} u="τ" s={price ? compactUsd(r.aYear * price) : ""} usd />
          </dl>
          <div className="c-more">
            <HowTo
              items={[
                { term: "Window", text: "From the newest UTC day row at least 7,200 blocks back (else the counter's start) to the newest block." },
                { term: "A block", text: "TotalTaoBurned's change over the window, divided by its blocks." },
                { term: "An hour, a day, a year", text: "A block times 300, times 7,200 and times 2,628,000." },
                { term: "New TAO", text: "TotalIssuance's change over the window, per block, times 7,200." },
                { term: "Added to supply", text: "New TAO less burned." },
                { term: "Dollars", text: "TAO at Hyperliquid's mid price." },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

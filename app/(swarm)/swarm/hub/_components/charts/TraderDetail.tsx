"use client";

import { useCallback } from "react";

import {
  BEST_HEAD,
  HELD_HEAD,
  LANE_HEAD,
  bestRows,
  heldTableRows,
  laneTableRows,
  layoutTraderLanes,
  layoutTraderPnl,
  traderLanesAnswer,
  traderPnlAnswer,
  type TraderRowProps,
} from "@/lib/hub/charts/topTraders";
import { num, shortAddress } from "@/lib/hub/format";
import ChartFigure from "./ChartFigure";

/** A small table in a detail: a header row, text cells; the side column coloured by side, the `signed` one by sign. */
function MiniTable({ caption, head, rows, side, signed }: { caption: string; head: string[]; rows: string[][]; side: number; signed: number }) {
  return (
    <div className="td-tw" role="region" aria-label={caption} tabIndex={0}>
      <table className="td-t">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={i >= side + 1 ? "n" : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => {
                const cls = [j >= side + 1 ? "n" : "", j === side ? (c === "Long" ? "sl" : c === "Short" ? "ss" : "") : "", j === signed ? (c.startsWith("+") ? "pos" : c.startsWith("-") ? "neg" : "") : ""]
                  .filter(Boolean)
                  .join(" ");
                return j === 0 ? (
                  <th key={j} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={j} className={cls || undefined}>
                    {c}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One account's detail (opened from its row in TopTraders): the facts strip, then on one time axis the 30-day PnL
 * line (the address's portfolio) and the positions it held (a lane per coin: its price, the stretches held long or
 * short, where each opened and went flat, the coin's PnL), the biggest trades (positions open to flat), the positions
 * now, and the address on Hyperliquid's explorer. A part that was not read says n/a. Labels and numbers only.
 */
export default function TraderDetail({ row }: { row: TraderRowProps }) {
  const d = row.detail;
  const who = shortAddress(row.address);
  const line = d.line;
  const lanes = d.lanes;
  const span = d.span;
  const pnlLayout = useCallback((w: number) => layoutTraderPnl(line ?? [], w, span), [line, span]);
  const laneLayout = useCallback((w: number) => (lanes ? layoutTraderLanes(lanes, w, span) : layoutTraderLanes({ from: 0, to: 1, lanes: [] }, w)), [lanes, span]);
  const facts = (
    <dl className="td-facts">
      {d.facts.map((f) => (
        <div key={f.label}>
          <dt>{f.label}</dt>
          <dd className={f.tone ? `tone-${f.tone}` : undefined}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
  const link = row.href ? (
    <a className="td-link" href={row.href} target="_blank" rel="noopener">
      View on Hyperliquid
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;
  // trades through sub-accounts: its own account's line, positions and trades would not explain its PnL
  if (d.via !== null)
    return (
      <div className="td">
        {facts}
        <section className="td-sec td-wide" aria-label={`How, ${who}`}>
          <span className="td-na">Traded through {d.via ? `${num(d.via)} sub-accounts` : "sub-accounts"}</span>
        </section>
        {link}
      </div>
    );
  return (
    <div className="td">
      {facts}
      <section className="td-sec td-wide" aria-label={`30-day PnL, ${who}`}>
        <h4 className="td-h">30D PnL</h4>
        {line ? (
          <ChartFigure
            id={`tt-pnl-${row.rank}`}
            question={`30-day PnL of ${who}`}
            answer={traderPnlAnswer(line)}
            layout={pnlLayout}
            design="full"
            focusStart="last"
          />
        ) : (
          <span className="td-na">n/a</span>
        )}
      </section>
      <section className="td-sec td-wide" aria-label={`Positions held, ${who}`}>
        <div className="td-hrow">
          <h4 className="td-h">Positions held, 30D</h4>
          <ul className="legend" aria-label="Key">
            <li>
              <span className="lk lk-rect k-long" aria-hidden="true" />
              Long
            </li>
            <li>
              <span className="lk lk-rect k-short" aria-hidden="true" />
              Short
            </li>
            <li>
              <span className="lk lk-line k-tick" aria-hidden="true" />
              Price
            </li>
          </ul>
        </div>
        {lanes && lanes.lanes.length ? (
          <>
            <ChartFigure
              id={`tt-lanes-${row.rank}`}
              question={`Positions held by ${who}`}
              answer={traderLanesAnswer(lanes)}
              layout={laneLayout}
              design="full"
            />
            <div className="sr-only">
              <table>
                <caption>Positions held by {who}, 30 days</caption>
                <thead>
                  <tr>
                    {LANE_HEAD.map((h) => (
                      <th key={h} scope="col">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {laneTableRows(lanes).map((r, i) => (
                    <tr key={i}>
                      <th scope="row">{r[0]}</th>
                      {r.slice(1).map((c, j) => (
                        <td key={j}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <span className="td-na">{lanes ? "None" : "n/a"}</span>
        )}
      </section>
      <section className="td-sec" aria-label={`Biggest trades, ${who}`}>
        <h4 className="td-h">Biggest trades</h4>
        {d.best && d.best.length ? (
          <MiniTable caption={`Biggest trades of ${who}, open to flat`} head={BEST_HEAD} rows={bestRows(d.best)} side={1} signed={6} />
        ) : (
          <span className="td-na">{d.best ? "None" : "n/a"}</span>
        )}
      </section>
      <section className="td-sec" aria-label={`Positions now, ${who}`}>
        <div className="td-hrow">
          <h4 className="td-h">Positions now</h4>
          {d.positions && d.positions.length && d.positionsOpen !== null ? (
            <span className="td-m">
              {num(d.positions.length)} of {num(d.positionsOpen)}
            </span>
          ) : null}
        </div>
        {d.positions && d.positions.length ? (
          <MiniTable caption={`Open positions of ${who}`} head={HELD_HEAD} rows={heldTableRows(d.positions)} side={1} signed={3} />
        ) : (
          <span className="td-na">{d.positions ? "None" : "n/a"}</span>
        )}
      </section>
      {link}
    </div>
  );
}

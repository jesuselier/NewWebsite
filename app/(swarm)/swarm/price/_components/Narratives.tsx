"use client";

import { useState } from "react";
import { compactUsd, moveTone, signedPct } from "@/lib/hub/format";
import { NARR_SPANS, narrRows, type NarrBook, type NarrSpan } from "@/lib/hub/narratives";
import Pick from "../../subnets/_components/Pick";

const dir = (x: number) => (x >= 0 ? "up" : "dn");

/**
 * AI crypto as a whole and against crypto's other narratives (Jesus, Dec 28, 2026: "Track AI Crypto market cap as a whole
 * / Against other narratives maybe"). One card: AI's market cap and its largest coins on one side, every narrative ranked
 * by its move on the other, AI's row the bright one. The span moves both. Bars grow from zero, so their length and side
 * are the move itself.
 */
export default function Narratives({ book }: { book: NarrBook }) {
  const [span, setSpan] = useState<NarrSpan>("30d");
  const ai = book.rows.find((r) => r.key === "ai")!;
  const { rows, max } = narrRows(book, span);
  const move = ai.ch[span];
  const lo = Math.min(0, ...rows.map((r) => r.v));
  const hi = Math.max(0, ...rows.map((r) => r.v));
  // where zero is, and how much of the track the longest bar may take
  const zero = max > 0 ? (-lo / (hi - lo || 1)) * 100 : 0;
  const per = 100 / (hi - lo || 1);
  return (
    <div className="nr">
      <div className="nr-top">
        <p className="nr-cap">
          <span>All AI coins together</span>
          <b>{compactUsd(ai.cap)}</b>
          {move === null ? null : <i className={moveTone(move)}>{signedPct(move)}</i>}
        </p>
        <Pick label="How far back" value={span} options={NARR_SPANS} onPick={setSpan} wide />
      </div>
      <div className="nr-two">
        <table className="nr-coins">
          <caption>Biggest AI coins</caption>
          <thead className="sr-only">
            <tr><th scope="col">Coin</th><th scope="col">Market cap</th><th scope="col">Change</th></tr>
          </thead>
          <tbody>
            {book.coins.map((c) => {
              const v = c.ch[span];
              return (
                <tr key={c.sym} data-tao={c.sym === "TAO" ? "" : undefined}>
                  <th scope="row">{c.name} <small>{c.sym}</small></th>
                  <td>{compactUsd(c.cap)}</td>
                  <td>{v === null ? "" : <b className={moveTone(v, 1)}>{signedPct(v, 1)}</b>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <table className="nr-rows">
          <caption>Against the rest of crypto</caption>
          <thead className="sr-only">
            <tr><th scope="col">Narrative</th><th scope="col">Bar</th><th scope="col">Change</th><th scope="col">Market cap</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} data-ai={r.key === "ai" ? "" : undefined}>
                <th scope="row">
                  <span>{r.name}</span>
                  <small>{r.what}</small>
                </th>
                <td className="nr-bar" aria-hidden="true">
                  <i className={dir(r.v)} style={{ left: `${r.v >= 0 ? zero : zero + r.v * per}%`, width: `${Math.max(0.6, Math.abs(r.v) * per)}%` }} />
                </td>
                <td><b className={moveTone(r.v, 1)}>{signedPct(r.v, 1)}</b></td>
                <td className="nr-size">{compactUsd(r.cap)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

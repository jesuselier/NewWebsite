"use client";

import { blockText, clockSec, stamp, taoOf, tau4 } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import { useBurns, type Blk } from "./burnsStore";

const SLOTS = 6;
const ZERO = BigInt(0);

/** A block's other burns: what it burned less its pool tax, never below 0. */
function otherOf(b: Blk): bigint {
  return b.thisBlock > b.tax ? b.thisBlock - b.tax : ZERO;
}

/**
 * Block by block (Ember's ledger, a graft): the newest blocks as the chain gives them, each with what it burned
 * (TaoBurnedThisBlock), its pool tax (the model on the newest pools) and the rest. The server renders the head entry's
 * block; the browser adds each new block at the top, up to 6 (4 on phones), and holds the empty slots' height so
 * nothing under the panel moves. Without JavaScript only the head's row shows, with its time in the meta.
 */
export default function Ledger() {
  const ledger = useBurns((s) => s.ledger);
  const on = useBurns((s) => s.on);
  const head = useBurns((s) => s.init.head);
  const rows = ledger.slice(0, SLOTS);
  const empty = SLOTS - rows.length;
  return (
    <section className="panel bs-ledger half" aria-labelledby="burns-ledger">
      <header className="p-head">
        <h2 className="p-title" id="burns-ledger">
          Block by block
        </h2>
        <p className="p-meta">
          {/* no count: the rows fill one a block from the first, 6 at most (4 on phones), so a count would be wrong
              at first, and two counts for CSS to pick from read as "6 4" in the plain text */}
          <span className="js-only">Newest first</span>
          <span className="no-js">{`Block ${blockText(head.block)}, ${stamp(head.ts)}`}</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <table className="lg">
            <caption className="sr-only">The newest blocks: what each burned, its pool tax and other burns, in TAO</caption>
            <thead>
              <tr>
                <th scope="col">Block</th>
                <th scope="col">UTC</th>
                <th scope="col" className="n">
                  Burned τ
                </th>
                <th scope="col" className="n">
                  Pool tax τ
                </th>
                <th scope="col" className="n">
                  Other τ
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b, i) => (
                <tr key={b.block} className={i === 0 && on && b.block > head.block ? "lg-row lg-new" : "lg-row"}>
                  <th scope="row">{blockText(b.block)}</th>
                  <td>{clockSec(b.ts)}</td>
                  <td className="n lg-v">{tau4(taoOf(b.thisBlock))}</td>
                  <td className="n">{tau4(taoOf(b.tax))}</td>
                  <td className="n">{tau4(taoOf(otherOf(b)))}</td>
                </tr>
              ))}
              {Array.from({ length: empty }, (_, i) => (
                <tr key={`e${i}`} className="lg-row lg-empty" aria-hidden="true">
                  <td colSpan={5} />
                </tr>
              ))}
            </tbody>
          </table>
          <div className="c-more">
            <HowTo
              items={[
                { term: "Burned", text: "TaoBurnedThisBlock: the TAO the block took out of supply." },
                { term: "Pool tax", text: "The pool liquidity tax on that block, from each pool's TAO as read." },
                { term: "Other", text: "Burned less the pool tax: fees, tips and the rest." },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

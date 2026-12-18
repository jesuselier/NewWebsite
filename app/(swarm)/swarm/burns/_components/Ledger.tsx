"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { BLOCK_MS, blockText, clockSec, stamp, taoOf, tau4 } from "@/lib/hub/burns";
import { polkadotBlockUrl, type BlockBurn } from "@/lib/hub/burnsBlock";
import HowTo from "../../hub/_components/charts/HowTo";
import BlockDetail, { useBlockReads } from "./BlockDetail";
import { useBurns, type Blk } from "./burnsStore";

const SLOTS = 6;
/** Rows a phone shows (burns.css .lg-x hides the rest under 641 px). */
const PHONE_ROWS = 4;
const ZERO = BigInt(0);

/** A block's pool tax and other burns: its own once its detail was read, else the model on the newest pools. */
function splitOf(b: Blk, burn: BlockBurn | null): { tax: bigint; other: bigint } {
  const tax = burn ? burn.tax : b.tax;
  return { tax, other: b.thisBlock > tax ? b.thisBlock - tax : ZERO };
}

/** The block the chain is at by the clock, from a known block and its time (12 s a block; read in handlers only). */
function guessNewest(block: number, ts: number): number {
  return block + Math.max(0, Math.floor((Date.now() - ts) / BLOCK_MS));
}

/**
 * Block by block (Ember's ledger, a graft): the newest blocks as the chain gives them, each with what it burned
 * (TaoBurnedThisBlock), its pool tax and the rest. The server renders the head entry's block; the browser adds each new
 * block at the top, up to 6 (4 on phones), and holds the empty slots' height so nothing under the panel moves. Without
 * JavaScript only the head's row shows, with its time in the meta, and its block number links to Polkadot.js.
 *
 * Each block number opens that block's detail under its row (BlockDetail, Dec 18, 2026): one open at a time, the
 * button's aria-expanded and aria-controls on the detail's row, Enter and Space as any button, Escape closes it, and a
 * tap anywhere on the row does the same as its number. While a row is open the list holds still (the rows as they
 * were when it opened), so no new block moves the reader's place; the detail counts the blocks since and its "+N new"
 * closes it and shows the newest. Closing shows the newest too. A block's own pool tax, once read, replaces the
 * model's on its row.
 */
export default function Ledger() {
  const ledger = useBurns((s) => s.ledger);
  const on = useBurns((s) => s.on);
  const head = useBurns((s) => s.init.head);
  const newest = useBurns((s) => s.mid.block);
  const poolsBy = useBurns((s) => s.pools.by);
  const reads = useBlockReads();
  const [open, setOpen] = useState<number | null>(null);
  const [held, setHeld] = useState<readonly Blk[] | null>(null);
  const focusTo = useRef<number | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const names = useMemo(() => new Map(head.subnets.map((s) => [s[0], { name: s[5], logoV: s[6] }] as const)), [head.subnets]);
  const pools = useMemo(() => [...poolsBy.values()].filter((r) => r > ZERO).length, [poolsBy]);
  const rows = (held ?? ledger).slice(0, SLOTS);
  const empty = SLOTS - rows.length;
  const pending = held && held.length ? Math.max(0, newest - held[0].block) : 0;

  // after a close by Escape or "+N new": the focus goes back to the block's number, or to the newest row's when the
  // block left the list or its row is hidden (a phone shows 4)
  useEffect(() => {
    const want = focusTo.current;
    if (want === null || open !== null) return;
    focusTo.current = null;
    const shown = [...(tableRef.current?.querySelectorAll<HTMLButtonElement>("button.lg-b") ?? [])].filter((x) => x.offsetParent !== null);
    (shown.find((x) => x.dataset.block === String(want)) ?? shown[0])?.focus();
  }, [open, held]);

  /** The newest block known: the chain's, or before the first one, the clock's guess from the head's time. */
  const newestNow = () => (on ? newest : guessNewest(head.block, head.ts));
  const close = (focus: number | null) => {
    focusTo.current = focus;
    setOpen(null);
    setHeld(null);
    reads.close();
  };
  const toggle = (block: number) => {
    if (open === block) {
      close(null);
      return;
    }
    // the panel beside (two columns, burns.css) keeps the row's height as it was closed: the grid's --lg-row
    const panel = panelRef.current;
    if (open === null && panel && panel.parentElement) panel.parentElement.style.setProperty("--lg-row", `${panel.offsetHeight}px`);
    setOpen(block);
    setHeld(rows);
    reads.open(block, newestNow());
  };
  const onRow = (e: MouseEvent<HTMLTableRowElement>, block: number) => {
    if ((e.target as Element).closest("button, a")) return;
    toggle(block);
  };
  /** Retry: the read starts and its button leaves, so the focus goes to the block's number (it stays, and names it). */
  const retry = (block: number) => {
    reads.retry(block, newestNow());
    tableRef.current?.querySelector<HTMLButtonElement>(`button.lg-b[data-block="${block}"]`)?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || open === null) return;
    e.preventDefault();
    close(open);
  };

  return (
    <section className="panel bs-ledger half" aria-labelledby="burns-ledger" onKeyDown={onKey} ref={panelRef}>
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
          <table className="lg" ref={tableRef}>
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
              {rows.map((b, i) => {
                const isOpen = open === b.block;
                const s = splitOf(b, reads.burnOf(b.block));
                const x = i >= PHONE_ROWS ? " lg-x" : "";
                const id = `lg-d-${b.block}`;
                return [
                  <tr
                    key={b.block}
                    className={`${i === 0 && on && b.block > head.block ? "lg-row lg-new" : "lg-row"}${isOpen ? " lg-open" : ""}${x}`}
                    onClick={(e) => onRow(e, b.block)}
                  >
                    <th scope="row">
                      <button type="button" className="lg-b js-only" data-block={b.block} aria-expanded={isOpen} aria-controls={id} onClick={() => toggle(b.block)}>
                        <span className="sr-only">Block </span>
                        {blockText(b.block)}
                        <i className="lg-chev" aria-hidden="true" />
                      </button>
                      {b.block === head.block ? (
                        <a className="lg-a no-js" href={polkadotBlockUrl(b.block)} target="_blank" rel="noopener">
                          {blockText(b.block)}
                          <span className="sr-only"> in Polkadot.js (opens in a new tab)</span>
                        </a>
                      ) : null}
                    </th>
                    <td>{clockSec(b.ts)}</td>
                    <td className="n lg-v">{tau4(taoOf(b.thisBlock))}</td>
                    <td className="n">{tau4(taoOf(s.tax))}</td>
                    <td className="n">{tau4(taoOf(s.other))}</td>
                  </tr>,
                  <tr key={`d${b.block}`} id={id} className={`lg-det${x}`} hidden={!isOpen}>
                    <td colSpan={5}>
                      {isOpen ? (
                        <BlockDetail
                          b={b}
                          view={reads.view(b.block)}
                          names={names}
                          pools={pools}
                          pending={pending}
                          onRetry={() => retry(b.block)}
                          onNewest={() => close(b.block)}
                        />
                      ) : null}
                    </td>
                  </tr>,
                ];
              })}
              {Array.from({ length: empty }, (_, i) => (
                <tr key={`e${i}`} className={`lg-row lg-empty${rows.length + i >= PHONE_ROWS ? " lg-x" : ""}`} aria-hidden="true">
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
                {
                  term: "A block's subnets",
                  text: "Tap a block number. Each subnet's pool tax in that block, from its pool as the block before left it plus that block's emission, by the chain's own rule. Older blocks open the link alone.",
                },
                {
                  term: "Polkadot.js",
                  text: "The open source block explorer: the block's extrinsics and events, on the same public node. Its pool tax events are each subnet's sum over its epoch, at the block that ends it, not one block's tax.",
                },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

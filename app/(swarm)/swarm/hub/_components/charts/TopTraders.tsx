"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { rowLabel, type TraderRowProps } from "@/lib/hub/charts/topTraders";
import { share, shortAddress, signedCompactUsd } from "@/lib/hub/format";
import TraderDetail from "./TraderDetail";

/** "On phones" (one detail open at a time): the same width as the hub's phone layouts. */
const PHONE = "(max-width: 599px)";

/** The header row's labels (wide panels only), and whether the column is right-aligned. */
const HEAD: [string, boolean][] = [
  ["#", false],
  ["Account", false],
  ["30D PnL", true],
  ["Made most on", false],
  ["Long / Short", false],
  ["Win", true],
  ["Trades", true],
  ["Style", false],
];

/** A cell with its own small label, shown where the header row is not (narrow panels). */
function Cell({ className, label, children }: { className: string; label: string; children: ReactNode }) {
  return (
    <span className={className}>
      <span className="tt-k">{label}</span>
      {children}
    </span>
  );
}

/** The split bar's width in px (drawn 1:1, so the 2 px gap between the sides stays 2 px). */
const BAR_W = 48;

/**
 * The long / short split of a row's positions PnL: a thin bar, long first (teal), then short (coral, hatched where
 * forced), a 2 px gap between them, next to the larger side in words ("Short 98%").
 */
function SplitBar({ split, read }: { split: TraderRowProps["split"]; read: boolean }) {
  if (!split) return <span className="tt-split tt-na">{read ? "None" : "n/a"}</span>;
  const both = split.long > 0 && split.short > 0;
  const lw = split.long <= 0 ? 0 : split.short <= 0 ? BAR_W : Math.min(BAR_W - 3, Math.max(1, Math.round(split.long * BAR_W) - 1));
  const sx = both ? lw + 2 : 0;
  return (
    <span className="tt-split">
      <svg width={BAR_W} height="6" viewBox={`0 0 ${BAR_W} 6`} aria-hidden="true" focusable="false">
        {lw > 0 ? <rect x="0" y="0" width={lw} height="6" rx="1" className="m-long" /> : null}
        {split.short > 0 ? <rect x={sx} y="0" width={BAR_W - sx} height="6" rx="1" className="m-short" /> : null}
      </svg>
      {split.short >= split.long ? <span className="tt-sv s">Short {share(split.short)}</span> : <span className="tt-sv l">Long {share(split.long)}</span>}
    </span>
  );
}

/**
 * Top traders, 30 days (BUILD-SPEC 7.3): the ranked list. Each row is a real button (aria-expanded, its accessible
 * name the row's words) that opens the account's detail under it (TraderDetail, drawn only while open); on phones one
 * detail is open at a time and the row opened is kept in view. Wide panels show a header row and one line per account;
 * narrow ones two lines with small labels. The tiles, How to read this and the table come from the server
 * (ChartPanel). Text nodes only.
 */
export default function TopTraders({ rows, answer }: { rows: TraderRowProps[]; answer: string }) {
  const id = useId();
  const [open, setOpen] = useState<number[]>([]);
  const last = useRef<HTMLButtonElement | null>(null);
  const toggle = (rank: number, el: HTMLButtonElement) => {
    last.current = el;
    setOpen((o) => {
      if (o.includes(rank)) return o.filter((x) => x !== rank);
      const phone = typeof window !== "undefined" && window.matchMedia(PHONE).matches;
      return phone ? [rank] : [...o, rank];
    });
  };
  // a detail closing above the row opened moves it up: keep the row in view
  useEffect(() => {
    const el = last.current;
    if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
    last.current = null;
  }, [open]);
  return (
    <div className="tt-fig">
      <p className="sr-only" id={`${id}-d`}>
        {answer}
      </p>
      <div className="tt-head" aria-hidden="true">
        {HEAD.map(([h, right]) => (
          <span key={h} className={right ? "r" : undefined}>
            {h}
          </span>
        ))}
      </div>
      <ol className="tt-list" aria-label="Top 10 accounts by 30-day PnL" aria-describedby={`${id}-d`}>
        {rows.map((r) => {
          const isOpen = open.includes(r.rank);
          const bid = `${id}-b${r.rank}`;
          const did = `${id}-r${r.rank}`;
          return (
            <li key={r.address} className={`tt-row${isOpen ? " open" : ""}`}>
              <button
                type="button"
                className="tt-btn"
                id={bid}
                aria-expanded={isOpen}
                aria-controls={did}
                aria-label={rowLabel(r)}
                onClick={(e) => toggle(r.rank, e.currentTarget)}
              >
                <span className="tt-rank">{r.rank}</span>
                <span className="tt-l1">
                  <span className="tt-addr">{shortAddress(r.address)}</span>
                  <span className={`tt-pnl${r.pnl > 0 ? " pos" : r.pnl < 0 ? " neg" : ""}`}>{signedCompactUsd(r.pnl)}</span>
                </span>
                <span className="tt-l2">
                  <Cell className="tt-coin" label="Made most on">
                    <span className="tt-cv">{r.topCoin ?? "n/a"}</span>
                  </Cell>
                  <SplitBar split={r.split} read={r.read} />
                  <Cell className="tt-win" label="Win">
                    {r.win === null ? "n/a" : share(r.win)}
                  </Cell>
                  <Cell className="tt-trades" label="Trades">
                    {r.trades ?? "n/a"}
                  </Cell>
                  <span className="tt-style" data-style={r.style ?? "none"}>
                    <i aria-hidden="true" />
                    {r.style ?? "n/a"}
                  </span>
                </span>
                <svg className="tt-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
                  <path d="M3 4.5 6 7.5 9 4.5" />
                </svg>
              </button>
              <div className="tt-detail" id={did} role="region" aria-labelledby={bid} hidden={!isOpen}>
                {isOpen ? <TraderDetail row={r} /> : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

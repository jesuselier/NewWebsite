"use client";

import { useCallback, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import { layoutTopTraders, topTraderLinkBoxes, ttModelWidth, topTradersHeight, type TopTraderRow } from "@/lib/hub/charts/topTraders";
import { shortAddress } from "@/lib/hub/format";
import ChartFigure, { DESIGN } from "./ChartFigure";
import { useChartWidth } from "./useChartWidth";

/**
 * Top traders, 30 days (BUILD-SPEC 7.3): the figure, plus each row's address as a real link to Hyperliquid's explorer,
 * placed over the figure where the layout leaves its room (a chart's marks are aria-hidden, links must not be). The
 * links share the figure's hover for a mouse and for keyboard focus only: pointing at or tabbing to an address shows
 * that row's tooltip (the figure is controlled through `active`). A tap on a link just opens the explorer, so it never
 * leaves a tooltip behind for the next tap on the chart. Before the first measure there is one link layer per server variant (the same
 * container queries show one), afterwards one at the exact width. The tiles, How to read this and the table come from
 * the server (ChartPanel).
 */
export default function TopTraders({ rows, links, question, answer }: { rows: TopTraderRow[]; links: (string | null)[]; question: string; answer: string }) {
  const [active, setActive] = useState<number | null>(null);
  const mouse = (i: number | null) => (e: PointerEvent<HTMLAnchorElement>) => {
    if (e.pointerType === "mouse") setActive(i);
  };
  // the row a keyboard focus showed (a tap also focuses the link, but must not drive the chart)
  const focused = useRef<number | null>(null);
  const focus = (i: number | null) => (e: FocusEvent<HTMLAnchorElement>) => {
    if (i !== null) {
      if (!e.currentTarget.matches(":focus-visible")) return;
      focused.current = i;
      setActive(i);
    } else if (focused.current !== null) {
      focused.current = null;
      setActive(null);
    }
  };
  const [ref, width] = useChartWidth<HTMLDivElement>();
  const layout = useCallback((w: number) => layoutTopTraders(rows, w), [rows]);
  const h = topTradersHeight(rows);
  const layer = (w: number, className: string) => {
    const mw = ttModelWidth(w);
    return (
      <ul className={className} aria-label="Accounts on Hyperliquid's explorer" key={className}>
        {topTraderLinkBoxes(rows, w).map((b, i) => {
          const href = links[i];
          const text = shortAddress(rows[i].address);
          const style = { left: `${(b.x / mw) * 100}%`, top: `${(b.y / h) * 100}%`, height: `${(b.h / h) * 100}%` };
          return (
            <li key={rows[i].address} style={style}>
              {href ? (
                <a
                  className="tt-a"
                  href={href}
                  target="_blank"
                  rel="noopener"
                  onPointerEnter={mouse(i)}
                  onPointerLeave={mouse(null)}
                  onFocus={focus(i)}
                  onBlur={focus(null)}
                >
                  {text}
                  <span className="sr-only"> (rank {rows[i].rank}, opens Hyperliquid&apos;s explorer in a new tab)</span>
                </a>
              ) : (
                <span className="tt-a">{text}</span>
              )}
            </li>
          );
        })}
      </ul>
    );
  };
  return (
    <div className="tt-fig" ref={ref}>
      <ChartFigure
        id="toptraders-fig"
        question={question}
        answer={answer}
        label="Top traders by 30-day PnL."
        layout={layout}
        design="half"
        active={active}
        onActive={setActive}
      />
      {width === null ? DESIGN.half.map((w, i) => layer(w, `tt-links cv-${i + 1}`)) : layer(width, "tt-links")}
    </div>
  );
}

import { Fragment } from "react";
import {
  LONG_SHORT_TABLE_COLUMNS,
  longShortAnswer,
  longShortHow,
  longShortSource,
  longShortTable,
  longShortTiles,
  longShortTotals,
  roundSplit,
  topCoins,
} from "@/lib/hub/charts/longShort";
import type { SourceResult, WhalesData } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import ChartSlot from "./charts/ChartSlot";
import HowTo from "./charts/HowTo";
import LongShortChart from "./charts/LongShortChart";
import TableView from "./charts/TableView";
import WhaleWords, { WhaleTiles } from "./charts/WhaleWords";
import Section from "./Section";

const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no positions are shown.";

/** Whose positions the panel shows and what the chart draws of them: the source, how many accounts it reads (the
 * largest by account value), and the coins drawn of all they hold ("top 10 of 176 coins"; the tiles are over all).
 * Each part keeps to one line (the space between two parts is the only break), so a narrow phone breaks the line
 * only between them. */
function WhoLine({ parts }: { parts: string[] }) {
  return (
    <p className="c-src ls-src">
      {parts.map((t, i) => (
        <Fragment key={i}>
          {i ? " " : null}
          <span>{i < parts.length - 1 ? `${t} ·` : t}</span>
        </Fragment>
      ))}
    </p>
  );
}

/**
 * Whale tracker (BUILD-SPEC section 4): one full-width panel, Long vs short, from hub-whales-v5. Dashboard style, with
 * no sentences: the header, 4 stat tiles computed from the data over every coin the accounts hold (long and short
 * share in one split tile, total notional, each side's uPnL), the source line naming the coins drawn, the chart of the 10 largest coins
 * (with each side's average entry and uPnL in columns on wide panels), nothing under it; data lines are in its "How
 * to read this" (the header's info icon), the full data in its table view, sources and definitions in the footer.
 * Every figure is the minute's server read: the uPnL is Hyperliquid's at that read, never recomputed from live prices.
 * (The Top traders and Largest open positions panels were removed on Dec 4, 2026.)
 */
export function WhaleSection({ whales, renderedAt }: { whales: SourceResult<WhalesData>; renderedAt: number }) {
  const d = whales.ok ? whales.data : null;
  const asOf = whales.ok ? whales.asOf : null;
  const ls = d ? { rows: topCoins(d.byCoin).map(roundSplit) } : null;
  const lsTotals = d && ls ? longShortTotals(d.byCoin, ls.rows, { accountsWithPositions: d.accountsWithPositions, accounts: d.accountsAnswered, positions: d.positionsTotal }) : null;
  return (
    <Section id="whales" title="Whale tracker" updated={asOf}>
      <ChartPanel
        id="longshort"
        title="Long vs short"
        source="whales"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={HL_DOWN}
        width="full"
        className="ls-p"
        tiles={ls && ls.rows.length && lsTotals ? <WhaleTiles tiles={longShortTiles(lsTotals)} /> : undefined}
        legend={d && ls && ls.rows.length ? <WhoLine parts={longShortSource(d.accountsAnswered, ls.rows.length, d.byCoin.length)} /> : undefined}
        table={
          ls && ls.rows.length ? (
            <TableView caption="Long and short notional, average entry and uPnL of the tracked accounts, 10 largest coins" columns={LONG_SHORT_TABLE_COLUMNS} rows={longShortTable(ls)} />
          ) : undefined
        }
        how={ls && lsTotals ? <HowTo items={longShortHow(ls, lsTotals).map((h) => ({ term: h.dt, text: <WhaleWords words={h.dd} /> }))} /> : undefined}
      >
        {ls && ls.rows.length ? (
          <LongShortChart rows={ls.rows} question="Long vs short" answer={longShortAnswer(ls)} />
        ) : d ? (
          <div className="ls-empty">
            <p>No open whale positions</p>
          </div>
        ) : (
          <ChartSlot name="longshort" height={480} />
        )}
      </ChartPanel>
    </Section>
  );
}

import { LONG_SHORT_TABLE_COLUMNS, longShortAnswer, longShortHow, longShortTable, longShortTiles, topCoins } from "@/lib/hub/charts/longShort";
import { num } from "@/lib/hub/format";
import type { CoinSplit, SourceResult, WhalesData } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import ChartSlot from "./charts/ChartSlot";
import HowTo from "./charts/HowTo";
import LongShortChart from "./charts/LongShortChart";
import TableView from "./charts/TableView";
import WhaleWords, { WhaleTiles } from "./charts/WhaleWords";
import Section from "./Section";

const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no positions are shown.";

/** Whose positions a panel shows: the source and how many accounts it reads (the largest by account value). */
function WhoLine({ accounts }: { accounts: number }) {
  return <p className="c-src">{`Hyperliquid · ${num(accounts)} largest accounts`}</p>;
}

// ---------- the small props each chart gets (the props travel twice, in the HTML and in the RSC payload)

const roundSplit = (c: CoinSplit): CoinSplit => ({ ...c, longUsd: Math.round(c.longUsd), shortUsd: Math.round(c.shortUsd) });

/**
 * Whale tracker (BUILD-SPEC section 4): one full-width panel, Long vs short, from hub-whales-v3. Dashboard style, with
 * no sentences: the header, 3 stat tiles computed from the data, the chart, nothing under it; data lines are in its
 * "How to read this" (the header's info icon), the full data in its table view, sources and definitions in the footer.
 * (Top traders and Largest open positions were taken out on Dec 4, 2026: "kinda useless", Jesus.)
 */
export function WhaleSection({ whales, renderedAt }: { whales: SourceResult<WhalesData>; renderedAt: number }) {
  const d = whales.ok ? whales.data : null;
  const asOf = whales.ok ? whales.asOf : null;
  const ls = d ? { rows: topCoins(d.byCoin).map(roundSplit) } : null;
  const lsTotals = d
    ? {
        coins: d.byCoin.length,
        allLong: d.byCoin.reduce((s, c) => s + c.longUsd, 0),
        allShort: d.byCoin.reduce((s, c) => s + c.shortUsd, 0),
        accountsWithPositions: d.accountsWithPositions,
        accounts: d.accountsQueried,
        positions: d.positionsTotal,
      }
    : null;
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
        tiles={ls && ls.rows.length ? <WhaleTiles tiles={longShortTiles(ls)} /> : undefined}
        legend={d && ls && ls.rows.length ? <WhoLine accounts={d.accountsQueried} /> : undefined}
        table={
          ls && ls.rows.length ? (
            <TableView caption="Long and short notional of the tracked accounts, 10 largest coins" columns={LONG_SHORT_TABLE_COLUMNS} rows={longShortTable(ls)} />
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

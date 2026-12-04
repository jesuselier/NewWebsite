import { LONG_SHORT_TABLE_COLUMNS, longShortAnswer, longShortHow, longShortTable, longShortTiles, topCoins } from "@/lib/hub/charts/longShort";
import { POSITIONS_FIRST, POSITIONS_ROWS, positionsHow, positionsTiles } from "@/lib/hub/charts/positions";
import { TOP_TRADERS_TABLE_COLUMNS, topTradersHow, topTradersTable, traderRow } from "@/lib/hub/charts/topTraders";
import { compactUsd, leverage, num, price, shortAddress, signedCompactUsd, utcTime } from "@/lib/hub/format";
import { explorerUrl } from "@/lib/hub/hyperliquid";
import { getTraders } from "@/lib/hub/sources-traders";
import { TOP_TRADERS_SHOWN, topTradersAnswer, topTradersTiles, traderViews } from "@/lib/hub/topTraders";
import type { CoinSplit, SourceResult, WhalesData } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import ChartSlot from "./charts/ChartSlot";
import HowTo from "./charts/HowTo";
import LongShortChart from "./charts/LongShortChart";
import TableView from "./charts/TableView";
import TopTraders from "./charts/TopTraders";
import WhaleWords, { WhaleTiles } from "./charts/WhaleWords";
import { Val } from "./Num";
import PanelShell from "./PanelShell";
import Section from "./Section";
import ShowMore from "./ShowMore";

const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no positions are shown.";

/** Whose positions a panel shows: the source and how many accounts it reads (the largest by account value). */
function WhoLine({ accounts }: { accounts: number }) {
  return <p className="c-src">{`Hyperliquid · ${num(accounts)} largest accounts`}</p>;
}

// ---------- the small props each chart gets (the props travel twice, in the HTML and in the RSC payload)

const roundSplit = (c: CoinSplit): CoinSplit => ({ ...c, longUsd: Math.round(c.longUsd), shortUsd: Math.round(c.shortUsd) });

/**
 * Whale tracker (BUILD-SPEC section 4): Long vs short, Top traders and Largest open positions, each full width.
 * Every panel reads hub-whales-v2. Each panel is dashboard style, with no sentences: the header, 3 stat tiles computed
 * from the data with the controls on their row, the chart, nothing under it; data lines are in its "How to read this"
 * (the header's info icon), the full data in its table view, sources and definitions in the footer.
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
      <TopTradersPanel whales={whales} renderedAt={renderedAt} />
      <WhalePositions whales={whales} renderedAt={renderedAt} />
    </Section>
  );
}

/**
 * Top traders (BUILD-SPEC 7.3): the top 10 by 30-day PnL (the hourly leaderboard) and how they made it: the tiles over
 * the group, then the ranked list (TopTraders: one button per account opening its detail). Reads the whale entry (the
 * ranking, positions now) and, for the 10, their hourly reads (getTraders: fills, portfolio); when those are missing
 * the list keeps its ranking and its cells read n/a. Async: the reads need the ranking, so they start once the whale
 * entry is in.
 */
async function TopTradersPanel({ whales, renderedAt }: { whales: SourceResult<WhalesData>; renderedAt: number }) {
  const d = whales.ok ? whales.data : null;
  const asOf = whales.ok ? whales.asOf : null;
  const ranked = d ? d.topTraders.rows.slice(0, TOP_TRADERS_SHOWN) : [];
  const reads = ranked.length ? await getTraders(ranked) : null;
  const views = d ? traderViews(ranked, reads && reads.ok ? reads.data.hows : {}, d.holdings, renderedAt, reads && reads.ok ? reads.data.positions : {}) : [];
  const rows = views.map((v) => traderRow(v, explorerUrl(v.row.address)));
  const heldAt = views.reduce<number | null>((t, v) => (v.posAt !== undefined && (t === null || v.posAt < t) ? v.posAt : t), null);
  return (
    <ChartPanel
      id="toptraders"
      title="Top traders"
      source="whales"
      asOf={asOf}
      renderedAt={renderedAt}
      unavailableText={HL_DOWN}
      width="full"
      tiles={rows.length ? <WhaleTiles tiles={topTradersTiles(views)} /> : undefined}
      table={
        rows.length ? (
          <TableView
            caption="Top 10 accounts by 30-day PnL and how they made it"
            columns={TOP_TRADERS_TABLE_COLUMNS}
            rows={topTradersTable(views, rows).map((r, i) => r.map((c, j) => (j === 1 && rows[i].href ? { text: c, href: rows[i].href as string } : c)))}
          />
        ) : undefined
      }
      how={
        d && asOf !== null && rows.length ? (
          <HowTo
            items={topTradersHow({ leaderboardAt: utcTime(d.topTraders.asOf), positionsAt: utcTime(asOf), heldAt: heldAt === null ? null : utcTime(heldAt), views }).map((h) => ({
              term: h.dt,
              text: h.dd,
            }))}
          />
        ) : undefined
      }
    >
      {rows.length ? (
        <TopTraders rows={rows} answer={topTradersAnswer(views)} />
      ) : d ? (
        <div className="tt-empty">
          <p>No ranked accounts</p>
        </div>
      ) : (
        <ChartSlot name="toptraders" height={480} />
      )}
    </ChartPanel>
  );
}

/** The positions table's columns (c0 to c8); a phone keeps #, Coin, Side, Notional, uPnL and Liq. */
const COLS = ["#", "Account", "Coin", "Side", "Notional", "Entry $", "uPnL", "Leverage", "Liq. price $"];

/**
 * Panel D: the largest open positions by notional. The stat tiles (how many of the 10 largest are shorts, their summed
 * notional and unrealized PnL), then a real table: 10 rows first at every width, all 25 with the button (all 25
 * without JavaScript). The side and uPnL are coloured (long teal, short coral; profit teal, loss coral). "How to read
 * this" (data lines) opens under the table from the header's info icon.
 */
export function WhalePositions({ whales, renderedAt }: { whales: SourceResult<WhalesData>; renderedAt: number }) {
  const d = whales.ok ? whales.data : null;
  const rows = d ? d.positions.slice(0, POSITIONS_ROWS) : [];
  const table = (
    <table className="wp" role="table" aria-labelledby="positions-t">
      <thead role="rowgroup">
        <tr role="row">
          {COLS.map((c, i) => (
            <th role="columnheader" scope="col" key={c} className={`c${i}`}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((p, i) => {
          const url = explorerUrl(p.address);
          const pnl = p.unrealizedPnlUsd > 0 ? " pos" : p.unrealizedPnlUsd < 0 ? " neg" : "";
          return (
            <tr role="row" key={`${p.address}-${p.coin}`} className={i >= POSITIONS_FIRST ? "r-more" : undefined}>
              <td role="cell" className="c0">
                {i + 1}
              </td>
              <td role="cell" className="c1">
                {url ? (
                  <a href={url} target="_blank" rel="noopener">
                    {shortAddress(p.address)}
                    <span className="sr-only"> (opens Hyperliquid&apos;s explorer in a new tab)</span>
                  </a>
                ) : (
                  shortAddress(p.address)
                )}
              </td>
              <td role="cell" className="c2">
                {p.coin}
              </td>
              <td role="cell" className={`c3 side-${p.side}`}>
                {p.side === "long" ? "Long" : "Short"}
              </td>
              <td role="cell" className="c4">
                <Val value={p.notionalUsd}>{compactUsd(p.notionalUsd)}</Val>
              </td>
              <td role="cell" className="c5">
                <Val value={p.entryPx}>{price(p.entryPx)}</Val>
              </td>
              <td role="cell" className={`c6${pnl}`}>
                <Val value={p.unrealizedPnlUsd}>{signedCompactUsd(p.unrealizedPnlUsd)}</Val>
              </td>
              <td role="cell" className="c7">
                {leverage(p.leverage, p.leverageType)}
              </td>
              <td role="cell" className="c8">
                {p.liquidationPx === null ? <span className="num">None</span> : <Val value={p.liquidationPx}>{price(p.liquidationPx)}</Val>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  return (
    <PanelShell
      id="positions"
      title="Largest open positions"
      source="whales"
      asOf={whales.ok ? whales.asOf : null}
      renderedAt={renderedAt}
      unavailableText={HL_DOWN}
      className="c-pos"
    >
      {d && rows.length ? <WhaleTiles tiles={positionsTiles(rows)} /> : null}
      {d && rows.length ? (
        <div className="pos-src">
          <WhoLine accounts={d.accountsQueried} />
        </div>
      ) : null}
      {d && rows.length > POSITIONS_FIRST ? (
        <ShowMore more={`Show all ${rows.length}`} less="Show fewer">
          {table}
        </ShowMore>
      ) : d && rows.length ? (
        table
      ) : (
        <div className="wp-empty">{d ? <p>No open positions</p> : null}</div>
      )}
      {d && rows.length ? (
        <div className="pos-more">
          <HowTo items={positionsHow(d.positionsTotal, rows.length)} />
        </div>
      ) : null}
    </PanelShell>
  );
}

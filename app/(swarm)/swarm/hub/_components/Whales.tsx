import { LONG_SHORT_TABLE_COLUMNS, longShortAnswer, longShortHow, longShortTable, longShortTiles, topCoins } from "@/lib/hub/charts/longShort";
import { POSITIONS_FIRST, POSITIONS_ROWS, positionsHow, positionsTiles } from "@/lib/hub/charts/positions";
import { TOP_TRADERS_TABLE_COLUMNS, chartRows, topTradersHow, topTradersTable, type TopTraderRow } from "@/lib/hub/charts/topTraders";
import { compactUsd, leverage, price, shortAddress, signedCompactUsd, utcTime } from "@/lib/hub/format";
import { explorerUrl } from "@/lib/hub/hyperliquid";
import { LIQ_COINS, packPath, roundLadder } from "@/lib/hub/liquidation";
import { topTradersAnswer, topTradersCounts, topTradersTiles } from "@/lib/hub/topTraders";
import type { CoinSplit, Holding, PricePaths, SourceResult, WhalesData } from "@/lib/hub/types";
import ChartPanel from "./charts/ChartPanel";
import ChartSlot from "./charts/ChartSlot";
import HowTo from "./charts/HowTo";
import LiqLevels, { type LiqCoinData } from "./charts/LiqLevels";
import LongShortChart from "./charts/LongShortChart";
import TableView from "./charts/TableView";
import TopTraders from "./charts/TopTraders";
import WhaleWords, { WhaleTiles } from "./charts/WhaleWords";
import { Val } from "./Num";
import PanelShell from "./PanelShell";
import Section from "./Section";
import ShowMore from "./ShowMore";

const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no positions are shown.";

// ---------- the small props each chart gets (the props travel twice, in the HTML and in the RSC payload)

/** Six decimals: a fraction printed to 0.1% (ROI) keeps its last digit (rounding to 4 would round twice). */
const round6 = (x: number) => Math.round(x * 1e6) / 1e6;
const roundSplit = (c: CoinSplit): CoinSplit => ({ ...c, longUsd: Math.round(c.longUsd), shortUsd: Math.round(c.shortUsd) });
const roundHolding = (h: Holding | undefined): Holding | undefined =>
  h && {
    longUsd: Math.round(h.longUsd),
    shortUsd: Math.round(h.shortUsd),
    n: h.n,
    largest: h.largest && { ...h.largest, notionalUsd: Math.round(h.largest.notionalUsd) },
  };

/** Every liquidation coin: its ladder (rounded) and its 30-day path, packed; the paths' state is checked in the browser. */
function liqCoins(d: WhalesData, paths: SourceResult<PricePaths>): LiqCoinData[] {
  return LIQ_COINS.map((coin) => {
    const ladder = d.ladders[coin];
    return { coin, ladder: ladder ? roundLadder(ladder) : null, path: paths.ok ? packPath(paths.data.coins[coin]) : null };
  });
}

/** The top 15 traders with their holdings (holding absent: the account did not answer). */
function traderRows(d: WhalesData): TopTraderRow[] {
  return d.topTraders.rows.map((t, i) => ({
    address: t.address,
    pnl: Math.round(t.pnl),
    roi: round6(t.roi),
    vlm: Math.round(t.vlm),
    accountValue: Math.round(t.accountValue),
    rank: i + 1,
    holding: roundHolding(d.holdings[t.address]),
  }));
}

/**
 * Whale tracker (BUILD-SPEC section 4): Liquidation levels (full), Long vs short and Top traders (half and half),
 * Largest open positions (full). Every panel reads hub-whales-v2; the liquidation chart also reads the price paths
 * (hub-hl-paths-v1) and degrades in place without them. Each panel is dashboard style, with no sentences: the header,
 * 3 stat tiles computed from the data with the controls on their row, the chart, nothing under it; data lines are in
 * its "How to read this" (the header's info icon), the full data in its table view, sources and definitions in the
 * footer.
 */
export function WhaleSection({ whales, paths, renderedAt }: { whales: SourceResult<WhalesData>; paths: SourceResult<PricePaths>; renderedAt: number }) {
  const d = whales.ok ? whales.data : null;
  const asOf = whales.ok ? whales.asOf : null;
  const coins = d ? liqCoins(d, paths) : [];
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
  const traders = d ? traderRows(d) : [];
  const shown = chartRows(traders);
  const ttAnswer = d && traders.length ? topTradersAnswer(d.topTraders.rows, d.holdings) : "";
  const ttUnread = d ? topTradersCounts(d.topTraders.rows, d.holdings).unread : 0;
  return (
    <Section id="whales" title="Whale tracker" updated={asOf}>
      <ChartPanel
        id="liq"
        title="Liquidation levels"
        source="whales"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={HL_DOWN}
        width="full"
      >
        {d ? (
          <LiqLevels coins={coins} pathsAsOf={paths.ok ? paths.asOf : null} renderedAt={renderedAt} accounts={{ queried: d.accountsQueried, answered: d.accountsAnswered }} />
        ) : (
          <ChartSlot name="liq" height={620} />
        )}
      </ChartPanel>
      <ChartPanel
        id="longshort"
        title="Long vs short"
        source="whales"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={HL_DOWN}
        width="half"
        tiles={ls && ls.rows.length ? <WhaleTiles tiles={longShortTiles(ls)} /> : undefined}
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
      <ChartPanel
        id="toptraders"
        title="Top traders"
        source="whales"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={HL_DOWN}
        width="half"
        tiles={d && traders.length ? <WhaleTiles tiles={topTradersTiles(d.topTraders.rows, d.holdings)} /> : undefined}
        table={
          traders.length ? (
            <TableView
              caption="Top 15 accounts by 30-day PnL and what they hold now"
              columns={TOP_TRADERS_TABLE_COLUMNS}
              rows={topTradersTable(traders).map((r, i) => {
                const href = explorerUrl(traders[i].address);
                return r.map((c, j) => (j === 1 && href ? { text: c, href } : c));
              })}
            />
          ) : undefined
        }
        how={d && asOf !== null ? <HowTo items={topTradersHow(utcTime(d.topTraders.asOf), utcTime(asOf), ttUnread).map((h) => ({ term: h.dt, text: h.dd }))} /> : undefined}
      >
        {shown.length ? (
          <TopTraders rows={shown} links={shown.map((t) => explorerUrl(t.address))} question="Top traders" answer={ttAnswer} />
        ) : d ? (
          <div className="tt-empty">
            <p>No ranked accounts</p>
          </div>
        ) : (
          <ChartSlot name="toptraders" height={480} />
        )}
      </ChartPanel>
      <WhalePositions whales={whales} renderedAt={renderedAt} />
    </Section>
  );
}

/** The positions table's columns (c0 to c8); a phone keeps #, Coin, Side, Notional, uPnL and Liq. */
const COLS = ["#", "Account", "Coin", "Side", "Notional", "Entry", "uPnL", "Leverage", "Liq. price"];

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

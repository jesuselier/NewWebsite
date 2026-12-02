import { LONG_SHORT_TABLE_COLUMNS, longShortAnswer, longShortAnswerWords, longShortFoot, longShortTable, topCoins } from "@/lib/hub/charts/longShort";
import { TOP_TRADERS_TABLE_COLUMNS, chartRows, topTradersFoot, topTradersTable, type TopTraderRow } from "@/lib/hub/charts/topTraders";
import { WHALE_DEFINITIONS } from "@/lib/hub/definitions";
import { compactUsd, leverage, num, price, shortAddress, signedCompactUsd, utcTime } from "@/lib/hub/format";
import { explorerUrl } from "@/lib/hub/hyperliquid";
import { LIQ_COINS, packPath, roundLadder } from "@/lib/hub/liquidation";
import { topTradersAnswer, topTradersAnswerParts } from "@/lib/hub/topTraders";
import type { CoinSplit, Holding, PricePaths, SourceResult, WhalePosition, WhalesData } from "@/lib/hub/types";
import type { Words } from "@/lib/hub/charts/liqLevels";
import ChartPanel from "./charts/ChartPanel";
import ChartSlot from "./charts/ChartSlot";
import LiqLevels, { type LiqCoinData } from "./charts/LiqLevels";
import LongShortChart from "./charts/LongShortChart";
import TableView from "./charts/TableView";
import TopTraders from "./charts/TopTraders";
import WhaleWords from "./charts/WhaleWords";
import { Val } from "./Num";
import PanelShell from "./PanelShell";
import Section from "./Section";
import ShowMore from "./ShowMore";

const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no positions are shown.";
/** Positions in the table (10 shown first). */
const ROWS = 25;
const ROWS_FIRST = 10;

const Q_LIQ = "Where would the biggest accounts get liquidated?";
const Q_LS = "Are the biggest accounts long or short?";
const Q_TT = "Who made the most, and what do they hold now?";

function accountsLine(d: WhalesData | null): string | undefined {
  if (!d) return undefined;
  return d.accountsAnswered < d.accountsQueried
    ? `${d.accountsAnswered} of ${d.accountsQueried} accounts`
    : `${d.accountsQueried} accounts`;
}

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
 * 01 Whale tracker (BUILD-SPEC section 4): Liquidation levels (full), Long vs short and Top traders (half and half),
 * Largest open positions (full), then the definitions. Every panel reads hub-whales-v2; the liquidation chart also
 * reads the price paths (hub-hl-paths-v1) and degrades in place without them.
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
  return (
    <Section
      id="whales"
      index="01"
      title="Whale tracker"
      line="Where the 150 largest active accounts on Hyperliquid would be liquidated, which side they are on, and who made the most this month. Crypto perps on Hyperliquid's main market only."
      definitions={WHALE_DEFINITIONS}
    >
      <ChartPanel
        id="liq"
        title="Liquidation levels"
        source="whales"
        sourceLabel="Hyperliquid"
        detail={accountsLine(d)}
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={HL_DOWN}
        width="full"
        question={Q_LIQ}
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
        sourceLabel="Hyperliquid"
        detail={accountsLine(d)}
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={HL_DOWN}
        width="half"
        question={Q_LS}
        answer={ls ? <WhaleWords words={longShortAnswerWords(ls)} /> : undefined}
        table={
          ls && ls.rows.length ? (
            <TableView caption="Long and short notional of the tracked accounts, 10 largest coins" columns={LONG_SHORT_TABLE_COLUMNS} rows={longShortTable(ls)} />
          ) : undefined
        }
        foot={ls && lsTotals ? <WhaleWords words={longShortFoot(ls, lsTotals)} /> : undefined}
      >
        {ls && ls.rows.length ? <LongShortChart rows={ls.rows} question={Q_LS} answer={longShortAnswer(ls)} /> : <ChartSlot name="longshort" height={480} />}
      </ChartPanel>
      <ChartPanel
        id="toptraders"
        title="Top traders"
        source="whales"
        sourceLabel="Hyperliquid leaderboard"
        asOf={asOf}
        renderedAt={renderedAt}
        unavailableText={HL_DOWN}
        width="half"
        question={Q_TT}
        answer={d && traders.length ? <WhaleWords words={topTradersAnswerParts(d.topTraders.rows, d.holdings)} /> : undefined}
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
        foot={d && asOf !== null ? topTradersFoot(utcTime(d.topTraders.asOf), utcTime(asOf)) : undefined}
      >
        {shown.length ? (
          <TopTraders rows={shown} links={shown.map((t) => explorerUrl(t.address))} question={Q_TT} answer={ttAnswer} />
        ) : d ? (
          <p className="c-a">The leaderboard lists no account that traded at least $1M in the last 30 days.</p>
        ) : (
          <ChartSlot name="toptraders" height={480} />
        )}
      </ChartPanel>
      <WhalePositions whales={whales} renderedAt={renderedAt} />
    </Section>
  );
}

const COLS = ["#", "Account", "Coin", "Side", "Notional", "Entry", "Mark", "Unrealized PnL", "Leverage", "Liq. price"];

/** "Of the 10 largest positions, 7 are shorts and 3 are longs. The biggest: a $52.2M BTC short." */
export function positionsAnswerWords(rows: WhalePosition[]): Words {
  const top = rows.slice(0, ROWS_FIRST);
  if (!top.length) return [];
  const shorts = top.filter((p) => p.side === "short").length;
  const longs = top.length - shorts;
  const word = (n: number, one: string) => `${num(n)} ${n === 1 ? one : `${one}s`}`;
  const big = top[0];
  return [
    { t: `Of the ${top.length} largest positions, ` },
    { t: word(shorts, "short"), b: true },
    { t: " and " },
    { t: word(longs, "long"), b: true },
    { t: `. The biggest: a ` },
    { t: compactUsd(big.notionalUsd), b: true },
    { t: ` ${big.coin} ${big.side}.` },
  ];
}

/**
 * Panel D: the largest open positions by notional. A real table (explicit ARIA roles, so the card layout on narrower
 * screens keeps its table semantics); 10 rows first, all 25 with the button (all 25 without JavaScript).
 */
export function WhalePositions({ whales, renderedAt }: { whales: SourceResult<WhalesData>; renderedAt: number }) {
  const d = whales.ok ? whales.data : null;
  const rows = d ? d.positions.slice(0, ROWS) : [];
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
          return (
            <tr role="row" key={`${p.address}-${p.coin}`} className={i >= ROWS_FIRST ? "r-more" : undefined}>
              <td role="cell" className="c0">
                <span className="k">#</span>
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
                <span className="k">Entry </span>
                <Val value={p.entryPx}>{price(p.entryPx)}</Val>
              </td>
              <td role="cell" className="c6">
                <span className="k">Mark </span>
                <Val value={p.markPx}>{price(p.markPx)}</Val>
              </td>
              <td role="cell" className="c7">
                <span className="k">uPnL </span>
                <Val value={p.unrealizedPnlUsd}>{signedCompactUsd(p.unrealizedPnlUsd)}</Val>
              </td>
              <td role="cell" className="c8">
                {leverage(p.leverage, p.leverageType)}
              </td>
              <td role="cell" className="c9">
                <span className="k">Liq </span>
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
      sourceLabel="Hyperliquid"
      detail={d ? `top ${rows.length} of ${num(d.positionsTotal)}` : undefined}
      asOf={whales.ok ? whales.asOf : null}
      renderedAt={renderedAt}
      unavailableText={HL_DOWN}
      className="c-pos"
    >
      {d && rows.length ? (
        <p className="c-a pos-a">
          <WhaleWords words={positionsAnswerWords(rows)} />
        </p>
      ) : null}
      {d && rows.length > ROWS_FIRST ? (
        <ShowMore more={`Show all ${rows.length}`} less={`Show top ${ROWS_FIRST}`}>
          {table}
        </ShowMore>
      ) : d && rows.length ? (
        table
      ) : (
        <div className="wp-empty">{d ? <p>None of the tracked accounts holds an open position right now.</p> : null}</div>
      )}
      {d && rows.length ? (
        <p className="c-foot pos-foot">
          uPnL is unrealized profit or loss. Liq is the price where Hyperliquid force-closes the position; None means the account&apos;s margin
          covers it. 25x is leverage: cross margin backs the position with the whole account, isolated with only its own margin. Mark is the
          price Hyperliquid values the coin&apos;s positions at. Crypto perps on Hyperliquid&apos;s main market only: stock, index and commodity perps on builder-deployed markets (such as xyz:SP500) are not read.
        </p>
      ) : null}
    </PanelShell>
  );
}

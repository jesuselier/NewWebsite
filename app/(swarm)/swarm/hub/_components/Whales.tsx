import { compactUsd, leverage, num, price, share, shortAddress, signedCompactUsd } from "@/lib/hub/format";
import { explorerUrl, longShare } from "@/lib/hub/hyperliquid";
import type { SourceResult, WhalesData } from "@/lib/hub/types";
import { Val } from "./Num";
import PanelShell from "./PanelShell";
import ShowMore from "./ShowMore";

const HL_DOWN = "Unavailable. Hyperliquid did not answer, so no positions are shown.";
/** Coins in the long vs short list, and positions in the table (10 shown first). */
const SPLIT_COINS = 8;
const ROWS = 25;
const ROWS_FIRST = 10;

function accountsLine(d: WhalesData | null): string | undefined {
  if (!d) return undefined;
  return d.accountsAnswered < d.accountsQueried
    ? `${d.accountsAnswered} of ${d.accountsQueried} accounts`
    : `${d.accountsQueried} accounts`;
}

/** Panel C: long and short notional per coin across the tracked accounts, as a split bar with direct labels. */
export function LongShort({ whales, renderedAt }: { whales: SourceResult<WhalesData>; renderedAt: number }) {
  const d = whales.ok ? whales.data : null;
  const rows = d ? d.byCoin.slice(0, SPLIT_COINS) : [];
  return (
    <PanelShell
      id="longshort"
      title="Long vs short"
      source="whales"
      sourceLabel="Hyperliquid"
      detail={accountsLine(d)}
      asOf={whales.ok ? whales.asOf : null}
      renderedAt={renderedAt}
      unavailableText={HL_DOWN}
      className="c-ls"
    >
      <ul className="ls">
        {(d ? rows : Array.from({ length: SPLIT_COINS }, () => null)).map((s, i) => {
          if (!s) return <li className="ls-it" key={i} />;
          const ls = longShare(s);
          return (
            <li className="ls-it" key={s.coin}>
              <p className="ls-head">
                <span className="lab">{s.coin}</span>
                <span className="ls-n">
                  <Val value={s.accounts}>{num(s.accounts)}</Val> {s.accounts === 1 ? "account" : "accounts"}
                </span>
              </p>
              <div className="split" aria-hidden="true">
                {s.longUsd > 0 ? <span className="s-long" style={{ flexGrow: s.longUsd }} /> : null}
                {s.shortUsd > 0 ? <span className="s-short" style={{ flexGrow: s.shortUsd }} /> : null}
              </div>
              <p className="ls-labs">
                <span>
                  Long <Val value={s.longUsd}>{compactUsd(s.longUsd)}</Val> · <Val value={ls}>{share(ls)}</Val>
                </span>
                <span>
                  Short <Val value={s.shortUsd}>{compactUsd(s.shortUsd)}</Val> ·{" "}
                  <Val value={ls === null ? null : 1 - ls}>{share(ls === null ? null : 1 - ls)}</Val>
                </span>
              </p>
            </li>
          );
        })}
      </ul>
    </PanelShell>
  );
}

const COLS = ["#", "Account", "Coin", "Side", "Notional", "Entry", "Mark", "Unrealized PnL", "Leverage", "Liq. price"];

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
      {d && rows.length > ROWS_FIRST ? (
        <ShowMore more={`Show all ${rows.length}`} less={`Show top ${ROWS_FIRST}`}>
          {table}
        </ShowMore>
      ) : d && rows.length ? (
        table
      ) : (
        <div className="wp-empty">{d ? <p>None of the tracked accounts holds an open position right now.</p> : null}</div>
      )}
    </PanelShell>
  );
}

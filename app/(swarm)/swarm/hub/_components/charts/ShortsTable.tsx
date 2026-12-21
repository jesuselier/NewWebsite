import type { ReactNode } from "react";
import { SHORTS_FIRST, shortsMoreWords, type NameSn, type ShortRow } from "@/lib/hub/charts/shorts";
import { OwnerButton, ShortWallets, WalletRow } from "./ShortWallet";
import ShortsFold from "./ShortsFold";

/** A subnet: its name, then its number muted ("SayGM SN28"); without a name the number alone. On phones a long name
 * wraps between its words inside the pinned column's limit (sh-nm), its number kept whole. */
function Subnet({ s }: { s: NameSn }) {
  if (!s.name) return <>{s.sn}</>;
  return (
    <span className="sh-nm">
      {s.name} <span className="sh-sn">{s.sn}</span>
    </span>
  );
}

/**
 * Subnet shorts' table (Dec 16, 2026): every open short shown (the SHORTS_ROWS largest by value now), one row each,
 * plain text (owners shortened, never linked). A server component; the rows come from lib/hub/charts/shorts.ts
 * shortsRows. P&L in the hub's up and down tones, Overdue in the down tone; no other colour. Under a panel body of
 * 800 px (phones, and 1,024 px windows with the side nav) the Owner column goes under the subnet's name; the Subnet
 * column stays pinned and the table scrolls sideways inside its own box where it does not fit (charts-bittensor.css,
 * sh- classes).
 *
 * Shorter wallets (Dec 16, 2026): a row of one of the 10 largest shorters (ShortRow.w, their place among `wallets`;
 * ShortRow.n, its netuid) is wrapped in WalletRow and its owner in OwnerButton (charts/ShortWallet.tsx, client
 * components): after hydration the owner opens that wallet's breakdown under the row. The server HTML of the rows is
 * today's; an owner that opens is in a span of the button's own box, so hydration moves no column.
 *
 * The SHORTS_FIRST largest show first, the rest behind a button (ShortsFold.tsx, Dec 21, 2026); all of them without
 * JavaScript. `total`: every open short, for the button's words.
 */
export default function ShortsTable({ rows, total, caption, wallets }: { rows: ShortRow[]; total: number; caption: string; wallets: string[] }) {
  // each wallet's rows by netuid, in table order: the open wallet's breakdown follows its row across a refresh
  const hosts = wallets.map((_, w) => rows.flatMap((r) => (r.w === w && r.n !== undefined ? [r.n] : [])));
  const table = (
    <div className="scr-wrap sh-wrap" role="region" aria-label="Subnet shorts, scrolls sideways" tabIndex={0}>
      <table className="sh-x" id="sh-x">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="sh-s">
              Subnet
            </th>
            <th scope="col" className="sh-o">
              Owner
            </th>
            <th scope="col">Value τ</th>
            <th scope="col">P&amp;L τ</th>
            <th scope="col">Collateral τ</th>
            <th scope="col">Rate</th>
            <th scope="col">Entry</th>
            <th scope="col">Price</th>
            <th scope="col">Opened</th>
            <th scope="col">Ends</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const more = i >= SHORTS_FIRST;
            const owner: ReactNode = r.w === undefined || r.n === undefined ? r.owner : <OwnerButton w={r.w} text={r.owner} />;
            const cells = (
              <>
                <th scope="row" className="sh-s">
                  <Subnet s={r.subnet} />
                  <span className="sh-own">{owner}</span>
                </th>
                <td className="sh-o">{owner}</td>
                <td>{r.value}</td>
                {/* the tone on a span inside the cell: .chg is inline-flex, which on the td itself stops it being a cell */}
                <td className={r.pnl.muted ? "sh-mu" : undefined}>{r.pnl.tone ? <span className={`chg ${r.pnl.tone}`}>{r.pnl.text}</span> : r.pnl.text}</td>
                <td>{r.collateral}</td>
                <td>{r.rate}</td>
                <td>{r.entry}</td>
                <td>{r.price}</td>
                <td>{r.opened}</td>
                <td className={r.ends.overdue ? "sh-od" : undefined}>{r.ends.text}</td>
              </>
            );
            return r.w === undefined || r.n === undefined ? (
              <tr key={r.key} className={more ? "r-more" : undefined}>
                {cells}
              </tr>
            ) : (
              <WalletRow key={r.key} w={r.w} n={r.n} more={more}>
                {cells}
              </WalletRow>
            );
          })}
        </tbody>
      </table>
    </div>
  );
  return (
    <ShortWallets wallets={wallets} rows={hosts}>
      {rows.length > SHORTS_FIRST ? <ShortsFold words={shortsMoreWords(rows.length, total)}>{table}</ShortsFold> : table}
    </ShortWallets>
  );
}

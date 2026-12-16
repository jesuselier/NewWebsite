import type { NameSn, ShortRow } from "@/lib/hub/charts/shorts";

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
 */
export default function ShortsTable({ rows, caption }: { rows: ShortRow[]; caption: string }) {
  return (
    <div className="scr-wrap sh-wrap" role="region" aria-label="Subnet shorts, scrolls sideways" tabIndex={0}>
      <table className="sh-x">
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
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="sh-s">
                <Subnet s={r.subnet} />
                <span className="sh-own">{r.owner}</span>
              </th>
              <td className="sh-o">{r.owner}</td>
              <td>{r.value}</td>
              {/* the tone on a span inside the cell: .chg is inline-flex, which on the td itself stops it being a cell */}
              <td className={r.pnl.muted ? "sh-mu" : undefined}>{r.pnl.tone ? <span className={`chg ${r.pnl.tone}`}>{r.pnl.text}</span> : r.pnl.text}</td>
              <td>{r.collateral}</td>
              <td>{r.rate}</td>
              <td>{r.entry}</td>
              <td>{r.price}</td>
              <td>{r.opened}</td>
              <td className={r.ends.overdue ? "sh-od" : undefined}>{r.ends.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

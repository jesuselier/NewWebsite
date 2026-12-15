import { EXCHANGES, EXCHANGES_SECTION, EXCHANGE_COLUMNS, EXCHANGE_DISCLOSURE, EXCHANGE_LINK_NOTE } from "@/lib/hub/exchanges";

/** A small arrow up and to the right: the link leaves the hub. Decorative (the link's name says so), in currentColor. */
function OutIcon() {
  return (
    <svg className="xch-ic" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
      <path d="M4.25 2.75h5v5M9 3 2.75 9.25" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Exchanges I use: the hub's last section, after The Attention Cycle and before the Join Swarm CTA, so the CTA keeps
 * its place right above the footer (lib/hub/exchanges.ts). One panel whose header is the section's head, as in the
 * table Jesus sent as the model: the title, then the referral disclosure on its own line, then one table (the
 * exchange's name as its link with a small outward arrow, what he uses it for, a KYC chip, the offer). Plain links in
 * text, no buttons, no rank, no logos, no gold; nothing here is a .cta-btn or a[data-join], so the gold hand-off
 * between the sidebar's Join Swarm and the CTA's button is untouched.
 * The explicit table roles keep the rows a table for assistive technology where phones show each row as a card
 * (charts-exchanges.css changes the rows' display there). Server component, static.
 */
export default function ExchangesSection() {
  const { id, label } = EXCHANGES_SECTION;
  return (
    <section className="sec panel xch" id={id} aria-labelledby={`${id}-h`}>
      <div className="p-head">
        <h2 className="p-title" id={`${id}-h`}>
          {label}
        </h2>
        <p className="p-meta xch-dis" id={`${id}-dis`}>
          {EXCHANGE_DISCLOSURE}
        </p>
      </div>
      <div className="p-body">
        <table className="xch-tb" role="table" aria-labelledby={`${id}-h`} aria-describedby={`${id}-dis`}>
          <thead role="rowgroup">
            <tr role="row">
              {EXCHANGE_COLUMNS.map((c) => (
                <th key={c} scope="col" role="columnheader">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {EXCHANGES.map((x) => (
              <tr key={x.name} role="row">
                <th scope="row" role="rowheader" className="xch-n">
                  <a className="xch-a" href={x.href} target="_blank" rel="sponsored noopener noreferrer">
                    {x.name}
                    <OutIcon />
                    <span className="sr-only">{EXCHANGE_LINK_NOTE}</span>
                  </a>
                </th>
                <td role="cell" className="xch-use">
                  {x.use}
                </td>
                <td role="cell" className="xch-kyc">
                  <span className="xch-k">{x.kyc}</span>
                </td>
                <td role="cell" className="xch-off">
                  {x.offer}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

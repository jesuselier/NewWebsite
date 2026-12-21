import { gammaUsd, spentPct, type GammaTableRow } from "@/lib/hub/gamma";
import HowTo from "../../hub/_components/charts/HowTo";
import ShortsFold from "../../hub/_components/charts/ShortsFold";
import ScreenerLogo from "../../hub/_components/ScreenerLogo";

/** The rows shown before the button (every row is in the HTML, and shows without JavaScript). */
const FIRST = 10;

/**
 * Gamma by subnet: the subnets ranked by gamma bought, each bar as long as what was bought there, its bright part
 * spent and its dark part not spent yet, so credit that only sits there is plain to see. A server component; the fold
 * and the logos are the hub's own.
 */
export default function GammaSubnets({ rows }: { rows: GammaTableRow[] }) {
  if (!rows.length) return null;
  const max = rows[0].bought;
  const hasWeek = rows.some((r) => r.week !== null);
  const table = (
    <table className="gs">
      <caption className="sr-only">Gamma bought and spent by subnet, in US dollars, most bought first</caption>
      <thead>
        <tr>
          <th scope="col">Subnet</th>
          <th scope="col" className="gs-bar">
            <span className="sr-only">Spent share</span>
          </th>
          <th scope="col">Bought</th>
          <th scope="col" className="gs-sp">
            Spent
          </th>
          {hasWeek ? <th scope="col">7 days</th> : null}
          <th scope="col" className="gs-us">
            Users
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.netuid} className={i >= FIRST ? "r-more" : undefined}>
            <th scope="row">
              <span className="gs-n">
                <span className="gs-lg">
                  <ScreenerLogo netuid={r.netuid} name={r.name} logo={r.logoV || null} />
                </span>
                <span className="gs-nm">
                  {r.name} <span className="gs-id">SN{r.netuid}</span>
                </span>
              </span>
            </th>
            <td className="gs-bar">
              <span className="gs-t" style={{ width: `${Math.max(1.5, (r.bought / max) * 100).toFixed(2)}%` }} aria-hidden="true">
                <i style={{ width: `${spentPct(r)}%` }} />
              </span>
              <span className="sr-only">{spentPct(r)}%</span>
            </td>
            <td>{gammaUsd(r.bought)}</td>
            <td className="gs-sp">{gammaUsd(r.spent)}</td>
            {hasWeek ? <td className="gs-wk">{r.week !== null ? gammaUsd(r.week) : ""}</td> : null}
            <td className="gs-us">{r.users}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <section className="panel full" aria-labelledby="gamma-subnets">
      <header className="p-head">
        <h2 className="p-title" id="gamma-subnets">
          Gamma by subnet
        </h2>
        <p className="p-meta">
          <span>{`${rows.length} subnets`}</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <p className="gs-k" aria-hidden="true">
            <span>
              <i className="ga-key spent" />
              Spent
            </span>
            <span>
              <i className="ga-key left" />
              Not spent yet
            </span>
          </p>
          {rows.length > FIRST ? <ShortsFold words={`Show all ${rows.length}`}>{table}</ShortsFold> : table}
          <div className="c-more">
            <HowTo
              items={[
                { term: "Bought", text: "Gamma made for the subnet, in US dollars at the time it was bought, counted from Nov 20." },
                { term: "Spent", text: "The part already used to pay the subnet's services." },
                { term: "Not spent yet", text: "Paid for, still held by the buyers." },
                { term: "7 days", text: "Bought today so far and in the six UTC days before it." },
                { term: "Users", text: "The keys that have spent gamma on the subnet." },
              ]}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

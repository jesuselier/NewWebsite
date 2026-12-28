import type { Overview } from "@/lib/hub/sources-subnet-pages";
import SubnetRow from "./SubnetRow";

const SHOWN = 10;
const SPANS = ["24 hours", "7 days", "30 days"] as const;

/** The largest subnets by market cap, each a link to its own page: price, three changes, the last 30 days as candles. */
export default function SubnetPrices({ view, base }: { view: Overview; base: string }) {
  const { taoUsd } = view;
  if (!view.hasUsd || taoUsd === null) return null;
  const rows = view.items
    .filter((x) => x.cap !== null && x.px !== null && x.open)
    .sort((a, b) => b.cap! - a.cap!)
    .slice(0, SHOWN);
  if (!rows.length) return null;
  return (
    <section className="pr-sec" aria-labelledby="pr-subs">
      <div className="pr-head">
        <h2 id="pr-subs">Biggest subnets</h2>
        <a className="btn-out" href={base}>All {view.items.length} subnets</a>
      </div>
      <div className="pr-card pr-flush">
        <table className="sp">
          <thead>
            <tr>
              <th scope="col">Subnet</th>
              <th scope="col">Price</th>
              {SPANS.map((s) => <th key={s} scope="col">{s}</th>)}
              <th scope="col">Market cap</th>
              <th scope="col">Last 30 days</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => <SubnetRow key={x.n} x={x} href={`${base}/${x.slug}`} taoUsd={taoUsd} at={view.at} />)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

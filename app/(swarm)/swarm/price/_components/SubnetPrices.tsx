import { compactUsd, signedPct } from "@/lib/hub/format";
import type { Overview } from "@/lib/hub/sources-subnet-pages";
import { priceText } from "@/lib/hub/subnetView";
import Logo from "../../subnets/_components/Logo";
import Shape from "../../subnets/_components/Shape";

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
            {rows.map((x) => (
              <tr key={x.n}>
                <th scope="row">
                  <a href={`${base}/${x.slug}`}>
                    <Logo netuid={x.n} name={x.name} logo={x.logo} size={36} />
                    <span>{x.name}</span>
                  </a>
                </th>
                <td className="sp-px">{priceText(x.px! * taoUsd, "usd")}</td>
                {SPANS.map((s, i) => {
                  const c = x.usd.sp[i];
                  return <td key={s} className={`sp-c${i}`}>{c ? <b className={c[2] >= 0 ? "up" : "dn"}>{signedPct(c[2], 1)}</b> : null}</td>;
                })}
                <td className="sp-cap">{compactUsd(x.cap! * taoUsd)}</td>
                <td className="sp-sh">{x.usd.shape ? <Shape shape={x.usd.shape} label={`${x.name}, the last 30 days`} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

import { PEOPLE, WHOP_BALANCE } from "@/lib/hub/affiliate";
import type { HubLinks } from "@/lib/hub/links";
import { REGULAR_COPY, SALE_COPY } from "@/lib/hub/sale";
import { SWARM_ORIGIN } from "@/lib/swarm";
import SiteFoot from "../../_member/SiteFoot";
import Title from "../../_member/Title";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import SubnetLife from "../../subnets/_components/SubnetLife";
import "../../subnets/_components/subnets.css";
import "../../whales/_components/whales.css";
import MyLink from "../_components/MyLink";
import { Earned, Percent } from "../_components/Share";
import "../_components/affiliate.css";

const PRICES = [["sale", SALE_COPY.now], ["regular", REGULAR_COPY.price]] as const;

// Affiliate (Jesus, Dec 30, 2026: 30% of what the people a member brings to Swarm pay, for as long as they pay): the offer,
// the member's own link with Copy, and what 1, 5 and 10 people bring at Swarm's own price (lib/hub/affiliate.ts). The
// price changes by the visitor's clock, as on the hub (sale.ts). For members: everyone else gets affiliate/page.tsx.
export default function Affiliate({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh dk afp">
      <GammaBarTop links={links} here="affiliate" />
      <main>
        <div className="sn-in">
          <Title name="Affiliate" />
          <section className="wh-card af-get" aria-labelledby="af-h">
            <h2 id="af-h">Get <Percent /></h2>
            <p>Every month, from everyone who joins Swarm with your link.</p>
            <MyLink join={`${SWARM_ORIGIN}/`} />
            <a className="af-paid" href={WHOP_BALANCE}>Paid to your Whop balance</a>
          </section>
          <ul className="af-ex" aria-label="What you earn">
            {PEOPLE.map((n) => (
              <li className="wh-card" key={n}>
                <i className="af-ppl" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} />)}</i>
                <span>{n} {n === 1 ? "person" : "people"}</span>
                {PRICES.map(([state]) => (
                  <b key={state} data-bf-show={state}><Earned state={state} people={n} /><small> a month</small></b>
                ))}
              </li>
            ))}
          </ul>
          <SiteFoot links={links}>
            Earnings shown at Swarm&rsquo;s price of {PRICES.map(([state, price]) => <span key={state} data-bf-show={state}>{price}</span>)}. Whop pays the commission and usually holds it for 30 days for new affiliates. A refund takes it back.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife />
    </div>
  );
}

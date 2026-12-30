import type { HubLinks } from "@/lib/hub/links";
import type { Overview } from "@/lib/hub/sources-subnet-pages";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import KeepFresh from "../../_member/KeepFresh";
import MembersOnly from "../../_member/MembersOnly";
import SignedIn from "../../_member/SignedIn";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import CandleField from "../_components/CandleField";
import Glance from "../_components/Glance";
import SubnetLife from "../_components/SubnetLife";
import SubnetTabs from "../_components/SubnetTabs";
import "../_components/subnets.css";
import SiteFoot from "../../_member/SiteFoot";

/** Every subnet: the page anyone may read, and the members' with every score in `view` (Dec 28, 2026). `soon`: made of old
 * readings, so it asks for the next copy. */
export default function SubnetList({ view, links, renderedAt, member, soon }: { view: Overview; links: HubLinks; renderedAt: number; member?: boolean; soon?: boolean }) {
  // the picture first for a visitor; a member came for the list
  const field = <CandleField items={view.items} base={links.subnets} hasUsd={view.hasUsd} taoUsd={view.taoUsd} />;
  return (
    <div className="gam sn">
      <GammaBarTop links={links} live here="subnets" title={member ? "Subnets" : undefined} />
      <main>
        <header className={member ? "sn-top sn-mb" : "sn-top"}>
          <h1>Bittensor Subnets</h1>
          <p>Bittensor is a network of AI projects, and each project is a subnet with its own token. {view.items.length ? `Here are all ${view.items.length}.` : ""}</p>
          <SubnetTabs base={links.subnets} here="prices" member={member} />
        </header>
        {view.items.length ? (
          <>
            {member ? null : field}
            <div className="sn-in">
              <Glance items={view.items} base={links.subnets} hasUsd={view.hasUsd} taoUsd={view.taoUsd} at={view.at} member={member} />
            </div>
            {member ? field : null}
            <div className="sn-in">
              <details className="ga-how sn-index">
                <summary>All subnets by number</summary>
                <ul>
                  {[...view.items].sort((a, b) => a.n - b.n).map((x) => (
                    <li key={x.n}>
                      <a href={`${links.subnets}/${x.slug}`} data-net={x.name}><i>{x.n}</i> {x.name}</a>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </>
        ) : (
          <p className="sn-in sg-none">The Bittensor chain isn&rsquo;t answering right now. Please try again in a few minutes.</p>
        )}
        <div className="sn-in">
          {member ? null : <MembersOnly show="subnets" links={links} back={links.subnets} renderedAt={renderedAt} />}
          {member ? null : <SignedIn />}
          <SiteFoot links={links}>
            Prices from the Bittensor chain and Hyperliquid.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
      {soon ? <KeepFresh at={view.at} soon /> : null}
    </div>
  );
}

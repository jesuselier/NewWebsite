import type { HubLinks } from "@/lib/hub/links";
import { REVENUE_URL } from "@/lib/hub/revenue";
import type { SubnetPairView } from "@/lib/hub/sources-subnet-pages";
import KeepFresh from "../../_member/KeepFresh";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import Compare from "../_components/Compare";
import SubnetLife from "../_components/SubnetLife";
import "../_components/subnets.css";
import SiteFoot from "../../_member/SiteFoot";

/** Two subnets side by side, for members (Dec 28, 2026). */
export default function SubnetPair({ view, links, soon }: { view: SubnetPairView; links: HubLinks; soon: boolean }) {
  return (
    <div className="gam sn">
      <GammaBarTop links={links} live here="subnets" />
      <main className="sn-in vs">
        <div className="sp-nav">
          <a className="sp-back" href={links.subnets}>All subnets</a>
        </div>
        <Compare base={links.subnets} a={view.a} b={view.b} moves={view.moves} size={view.size} know={view.know} taoUsd={view.taoUsd} />
        <SiteFoot links={links}>
          Prices from the Bittensor chain and Hyperliquid, revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a>.
        </SiteFoot>
      </main>
      <SubnetLife live />
      <KeepFresh at={view.a.server.at} soon={soon} />
    </div>
  );
}

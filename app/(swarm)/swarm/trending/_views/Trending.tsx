import type { HubLinks } from "@/lib/hub/links";
import DeskFirst from "../../_member/DeskFirst";
import MemberTabs from "../../_member/MemberTabs";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import SubnetLife from "../../subnets/_components/SubnetLife";
import "../../subnets/_components/subnets.css";
import "../../whales/_components/whales.css";
import TrendDesk from "../_components/TrendDesk";
import "../_components/trending.css";
import SiteFoot from "../../_member/SiteFoot";

// Trending (Jesus, Dec 28, 2026: "You know how pump fun has a new pairs screen? Or like a trending tab? We definitely need
// one of those"; "Live trades should be by the trending tab"): the subnets that moved over 5% in an hour, in TAO, every trade as
// its block arrives, and the newest subnets. For members:
// joinswarm.ai/trending shows them this, and everyone else trending/page.tsx. Its numbers come after it (sources-desk.ts).
export default function Trending({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh trp">
      <DeskFirst page="trending" />
      <GammaBarTop links={links} live here="trending" />
      <main>
        <header className="sn-top wh-hero">
          <h1>Trending</h1>
          <MemberTabs links={links} here="trending" />
        </header>
        <div className="sn-in">
          <TrendDesk base={links.subnets} terminal={links.terminal} />
          <SiteFoot links={links}>
            From the Bittensor chain.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

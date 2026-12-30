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
import "../../trending/_components/trending.css";
import "../../terminal/_components/terminal.css";
import Portfolio from "../_components/Portfolio";
import "../_components/portfolio.css";
import "../_components/worth.css";
import SiteFoot from "../../_member/SiteFoot";

// The members' Portfolio (Dec 28, 2026), the first page they see. joinswarm.ai/portfolio shows members this, and everyone
// else portfolio/page.tsx. What they hold is read by their own browser and never reaches the site.
export default function PortfolioView({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh pfv">
      <DeskFirst page="terminal" />
      <GammaBarTop links={links} live here="portfolio" />
      <main>
        <div className="sn-in">
          <header className="tm-title"><h1>Portfolio</h1><MemberTabs links={links} here="portfolio" /></header>
          <Portfolio base={links.subnets} />
          <SiteFoot links={links}>
            From the Bittensor chain and Hyperliquid.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

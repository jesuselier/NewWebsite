import type { HubLinks } from "@/lib/hub/links";
import DeskFirst from "../../_member/DeskFirst";
import MemberTabs from "../../_member/MemberTabs";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import { DISCLAIMER } from "../../hub/_components/Footer";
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

// The members' Portfolio (Dec 28, 2026), the first page they see. joinswarm.ai/portfolio shows members this, and everyone
// else portfolio/page.tsx. What they hold is read by their own browser and never reaches the site.
export default function PortfolioView({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh pfv">
      <DeskFirst page="terminal" />
      <GammaBarTop links={links} here="portfolio" />
      <main>
        <div className="sn-in">
          <header className="tm-title"><h1>Portfolio</h1><MemberTabs links={links} here="portfolio" /></header>
          <Portfolio base={links.subnets} />
          <details className="hr">
            <summary>How to read this</summary>
            <dl className="sf-why">
              <div><dt>Your address</dt><dd>Your browser asks Bittensor&rsquo;s public nodes directly. Swarm never receives the address, and a public address can&rsquo;t move anything.</dd></div>
              <div><dt>The green or red number</dt><dd>What the prices made or lost on what you held at the time. Tokens you added, sent or earned from staking are not in it. They have their own number.</dd></div>
              <div><dt>Slide over the chart</dt><dd>The big number becomes what it was all worth then.</dd></div>
              <div><dt>Alerts</dt><dd>Moves over 5% in an hour, changes of 10% or more in a day (5% for TAO), wallets that bought or sold over $100,000, and a high risk of removal, for the coins you hold.</dd></div>
              <div><dt>By hand</dt><dd>Coins on an exchange have no address of yours. Type them in, and they count as held the whole time.</dd></div>
            </dl>
          </details>
          <footer className="ga-foot">
            <p>{DISCLAIMER} From the Bittensor chain and Hyperliquid.</p>
            <a href={links.hub}>Swarm hub</a>
          </footer>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

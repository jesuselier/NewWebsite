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
import TerminalDesk from "../_components/TerminalDesk";
import "../../trending/_components/trending.css";
import "../_components/terminal.css";

// The members' terminal (Dec 28, 2026). joinswarm.ai/terminal shows members this, and everyone else terminal/page.tsx.
// Its numbers come after it (lib/hub/sources-desk.ts). On a computer the bar has the members' pages in it and the tiles
// start right under one row of controls, so a whole screen of them shows at once (Dec 29, 2026).
export default function TerminalView({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh tmv">
      <DeskFirst page="terminal" />
      <GammaBarTop links={links} here="terminal" tabs={<MemberTabs links={links} here="terminal" />} />
      <main>
        <div className="tm-in">
          <h1 className="sr-only">Terminal</h1>
          <TerminalDesk base={links.subnets} />
          <details className="hr">
            <summary>How to read this</summary>
            <dl className="sf-why">
              <div><dt>Arrange it</dt><dd>Carry a tile by its title bar, pull its bottom right corner to resize it, and use the sliders to choose what it shows. The arrows beside them give it the whole screen, and Escape gives it back. Your screens are kept in this browser.</dd></div>
              <div><dt>Tap a subnet</dt><dd>In any list, and the charts and the biggest wallets go to it, unless you told one to stay where it is.</dd></div>
              <div><dt>Follow a subnet</dt><dd>The plus over the tiles, or the star in a subnet&rsquo;s window. The row on top and the Following part of Activity are yours alone.</dd></div>
              <div><dt>Filters</dt><dd>The sliders on Watchlist, Trending and Movers leave out subnets by market cap, volume or score.</dd></div>
              <div><dt>TAO trend</dt><dd>The band runs between the average of the past 20 weeks and the 21-week EMA, an average that gives recent weeks more weight. Many traders call it an uptrend above the band and a downtrend below it.</dd></div>
              <div><dt>Subnet season</dt><dd>How many subnets gained on TAO itself. Three in four or more is a subnet season, one in four or fewer a TAO season.</dd></div>
              <div><dt>Team wallets</dt><dd>What left the wallets each team is known to own. Tokens that moved may have been sold, or paid to staff, or sent to another wallet.</dd></div>
              <div><dt>My wallet</dt><dd>Your browser asks Bittensor&rsquo;s public node directly. Swarm never receives the address.</dd></div>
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

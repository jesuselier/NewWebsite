import type { HubLinks } from "@/lib/hub/links";
import { newsOn } from "@/lib/hub/sources-news";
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
import "../../portfolio/_components/portfolio.css";
import "../_components/terminal.css";

const help = (news: boolean) => (
  <dl className="tm-help">
    <div><dt>Arrange it</dt><dd>Carry a tile by its title bar, and pull its bottom right corner to resize it. Point at it for its two buttons: the sliders choose what it shows, the arrows give it the whole screen, and Escape gives it back. On a phone, Arrange changes the order. Your layout is kept in this browser.</dd></div>
    <div><dt>Subnets</dt><dd>Trending is every move over 5% within an hour, the newest on top. Holders puts the subnet with the most wallets first, Top the biggest market cap. The star is your watchlist. Tap a subnet and the chart, its numbers, its trades and its wallets go to it.</dd></div>
    <div><dt>Over the chart</dt><dd>Liquidity is the TAO in the subnet&rsquo;s pool, which is what everyone could sell into. Top 10 hold is the ten biggest wallets&rsquo; part of all its tokens. The second row is what its score goes by: green is good, orange is worth a look, red is a risk.</dd></div>
    <div><dt>B and S</dt><dd>Your own buys and sells, from the wallets on your Portfolio page. Point at one, or tap it, for the amount, the price and how it did since.</dd></div>
    <div><dt>Go back in time</dt><dd>Drag a chart to move through its past, and scroll over it or pinch it to see more or less at once. A subnet goes back to the first day it traded, TAO to March 2023. Now brings you back.</dd></div>
    <div><dt>Watchlist</dt><dd>Tap the star next to a subnet or a wallet to add it, and again to take it off. Whale watch has the same wallets, and Activity&rsquo;s Starred part goes by the same stars.</dd></div>
    <div><dt>Filters</dt><dd>The sliders on Watchlist, Trending and Movers leave out subnets by market cap, volume or score.</dd></div>
    <div><dt>Signals</dt><dd>What is posted in the Swarm Discord&rsquo;s signals channel, and Bittensor&rsquo;s own announcements. New posts come in on their own.</dd></div>
    <div><dt>News</dt><dd>{news ? <>What the subnets&rsquo; teams post on X, without replies and reposts, new subnets</> : <>New subnets</>}, and trades from $20,000, or smaller ones by a team or a wallet you starred. The newest on top. The menu in its title bar goes to your watchlist, or to the subnet on the chart.</dd></div>
    <div><dt>TAO trend</dt><dd>The band runs between the average of the past 20 weeks and the 21-week EMA, an average that gives recent weeks more weight. Many traders call it an uptrend above the band and a downtrend below it.</dd></div>
    <div><dt>Subnet season</dt><dd>How many subnets gained on TAO itself. Three in four or more is a subnet season, one in four or fewer a TAO season.</dd></div>
    <div><dt>Team wallets</dt><dd>What left the wallets each team is known to own. Tokens that moved may have been sold, or paid to staff, or sent to another wallet.</dd></div>
    <div><dt>Portfolio</dt><dd>The same wallets as on your Portfolio page. Your browser asks Bittensor&rsquo;s public node directly. Swarm never receives the address.</dd></div>
  </dl>
);

// The members' terminal (Dec 28, 2026). joinswarm.ai/terminal shows members this, and everyone else terminal/page.tsx.
// Its numbers come after it (lib/hub/sources-desk.ts). On a computer the bar has the members' pages in it and the tiles
// start right under it, so a whole screen of them shows at once (Dec 29, 2026).
export default function TerminalView({ links }: { links: HubLinks }) {
  const news = newsOn();
  return (
    <div className="gam sn wh tmv">
      <DeskFirst page="terminal" next />
      <GammaBarTop links={links} here="terminal" tabs={<MemberTabs links={links} here="terminal" />} />
      <main>
        <div className="tm-in">
          <h1 className="sr-only">Terminal</h1>
          <TerminalDesk base={links.subnets} help={help(news)} foot={`${DISCLAIMER} From the Bittensor chain${news ? ", X" : ""} and Hyperliquid.`} />
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

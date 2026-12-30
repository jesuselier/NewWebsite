import type { HubLinks } from "@/lib/hub/links";
import DeskFirst from "../../_member/DeskFirst";
import MemberTabs from "../../_member/MemberTabs";
import SiteFoot from "../../_member/SiteFoot";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import SubnetLife from "../../subnets/_components/SubnetLife";
import "../../subnets/_components/subnets.css";
import "../../whales/_components/whales.css";
import CoinDesk from "../_components/CoinDesk";
import "../_components/crypto.css";

// Crypto (Jesus, Dec 29, 2026: "for people that aren't interested in bittensor we should have a more general momentum
// indicator for looking at normal cryptos and also risk on/ risk off whether you should hold or trade them", "in a
// different section of it"): the market in one word, then every main coin's momentum and its trade or hold score. For
// members: joinswarm.ai/crypto shows them this, and everyone else crypto/page.tsx. Its numbers come after it
// (sources-desk.ts, sources-coins.ts); the rules are lib/hub/coins.ts.
export default function Crypto({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh cyp">
      <DeskFirst page="crypto" />
      <GammaBarTop links={links} live here="crypto" />
      <main>
        <header className="sn-top wh-hero">
          <h1>Crypto</h1>
          <MemberTabs links={links} here="crypto" />
        </header>
        <div className="sn-in">
          <CoinDesk />
          <details className="hr">
            <summary>How to read this</summary>
            <dl className="sf-why">
              <div><dt>Risk on, risk off</dt><dd>Risk on is when money goes into risky things like altcoins, risk off when it leaves them. Six signs are counted: 4 or more is risk on, 2 or fewer is risk off, over the past three days. It says what the market is doing now, not what it does next.</dd></div>
              <div><dt>Momentum</dt><dd>Which way a coin&rsquo;s price is going, in six checks: over its average of the past 20, 50 and 200 days, and up over 7, 30 and 90 days. 5 or 6 is up, 2 to 4 mixed, 0 or 1 down.</dd></div>
              <div><dt>Trade or Hold</dt><dd>A score out of 100. Half is the price: how far it is from its 1-year high and its 200-day average. Half is the supply: how much it grew in a year, what the coin does against that, and how many coins are out. 60 and over is a long-term hold, under 40 a trade.</dd></div>
              <div><dt>Both together</dt><dd>Momentum is for a trade: it can turn in days. The score is for a hold: it moves slowly. A coin can be a hold while its price is going down.</dd></div>
            </dl>
          </details>
          <SiteFoot links={links}>
            Prices from Hyperliquid. Coins in circulation from <a href="https://coinmarketcap.com/" target="_blank" rel="noopener nofollow">CoinMarketCap</a>.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

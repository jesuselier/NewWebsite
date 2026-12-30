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
          <SiteFoot links={links}>
            Prices from Hyperliquid. Coins in circulation from <a href="https://coinmarketcap.com/" target="_blank" rel="noopener nofollow">CoinMarketCap</a>.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

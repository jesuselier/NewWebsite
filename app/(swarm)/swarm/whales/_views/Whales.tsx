import type { HubLinks } from "@/lib/hub/links";
import DeskFirst from "../../_member/DeskFirst";
import MemberTabs from "../../_member/MemberTabs";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import SubnetLife from "../../subnets/_components/SubnetLife";
import "../../subnets/_components/subnets.css";
import WhalesDesk from "../_components/WhalesDesk";
import "../_components/whales.css";
import SiteFoot from "../../_member/SiteFoot";

// Whale watch (Jesus, Dec 28, 2026: "a tab where I can do whale watch / Top whale wallets that are moving or I might want
// to track"): every move over $100,000 in a subnet's token, and the biggest wallets with
// what they hold ("Only subnets"). For members: joinswarm.ai/whales shows them this, and everyone else whales/page.tsx. Its numbers
// come after it (lib/hub/sources-desk.ts).
export default function Whales({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh">
      <DeskFirst page="whales" />
      <GammaBarTop links={links} live here="whales" />
      <main>
        <header className="sn-top wh-hero">
          <h1>Whale Watch</h1>
          <MemberTabs links={links} here="whales" />
        </header>
        <div className="sn-in">
          <WhalesDesk base={links.subnets} />
          <details className="hr">
            <summary>How to read this</summary>
            <dl className="sf-why">
              <div><dt>Starred</dt><dd>Tap the star next to a wallet to track it. For any other wallet, paste its address into the search. Your stars are kept in this browser, and the Terminal&rsquo;s watchlist has the same ones. What changed starts at $1,000, and tokens that went to another wallet count there too.</dd></div>
              <div><dt>Added</dt><dd>The wallet has more of the token than before: it bought, or it earned rewards. A new position is a token it had none of before.</dd></div>
              <div><dt>Sold</dt><dd>The wallet has less of the token. Tokens that only went to another wallet don&rsquo;t count. Sold 72% is how much of what it had is gone, and the subnets one wallet sold are one row.</dd></div>
              <div><dt>Team</dt><dd>The wallet owns the subnet, is run by its owner, or carries the subnet&rsquo;s own name on the chain.</dd></div>
              <div><dt>Likely team</dt><dd>It got most of its tokens straight from the team&rsquo;s own wallet. Nobody has confirmed whose it is.</dd></div>
              <div><dt>Exchange</dt><dd>Coins an exchange keeps for its customers.</dd></div>
              <div><dt>Only an address</dt><dd>Nobody has said whose the wallet is. It could be one person, a fund or a company.</dd></div>
            </dl>
          </details>
          <SiteFoot links={links}>
            From the Bittensor chain, at today&rsquo;s prices.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

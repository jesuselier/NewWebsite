import type { HubLinks } from "@/lib/hub/links";
import MemberTabs from "../../_member/MemberTabs";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import { DISCLAIMER } from "../../hub/_components/Footer";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import SubnetLife from "../../subnets/_components/SubnetLife";
import "../../subnets/_components/subnets.css";
import WhalesDesk from "../_components/WhalesDesk";
import "../_components/whales.css";

// Whale watch (Jesus, Dec 28, 2026: "a tab where I can do whale watch / Top whale wallets that are moving or I might want
// to track"): every move over $100,000, every trade as its block arrives, and the hundred biggest wallets with what they
// hold. For members: joinswarm.ai/whales shows them this, and everyone else whales/page.tsx. Its numbers
// come after it (lib/hub/sources-desk.ts).
export default function Whales({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh">
      <GammaBarTop links={links} here="whales" />
      <main>
        <header className="sn-top wh-hero">
          <h1>Whale watch</h1>
          <MemberTabs links={links} here="whales" />
        </header>
        <div className="sn-in">
          <WhalesDesk base={links.subnets} />
          <details className="hr">
            <summary>How to read this</summary>
            <dl className="sf-why">
              <div><dt>Added</dt><dd>The wallet has more of the token than before: it bought, or it earned rewards.</dd></div>
              <div><dt>Sold</dt><dd>The wallet has less of the token, and no other wallet received the same amount.</dd></div>
              <div><dt>Sent</dt><dd>The tokens went to another wallet as they were. Nothing was sold.</dd></div>
              <div><dt>Staked TAO</dt><dd>TAO a wallet keeps with a validator to earn rewards, without choosing a subnet.</dd></div>
              <div><dt>Team</dt><dd>The wallet owns the subnet, is run by its owner, or carries the subnet&rsquo;s own name on the chain.</dd></div>
              <div><dt>Likely team</dt><dd>It got most of its tokens straight from the team&rsquo;s own wallet. Nobody has confirmed whose it is.</dd></div>
              <div><dt>Exchange</dt><dd>Coins an exchange keeps for its customers. More TAO going in often means people are getting ready to sell.</dd></div>
              <div><dt>Only an address</dt><dd>Nobody has said whose the wallet is. It could be one person, a fund or a company.</dd></div>
            </dl>
          </details>
          <footer className="ga-foot">
            <p>{DISCLAIMER} From the Bittensor chain, at today&rsquo;s prices.</p>
            <a href={links.hub}>Swarm hub</a>
          </footer>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

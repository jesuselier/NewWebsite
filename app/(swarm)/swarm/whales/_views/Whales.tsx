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
// to track"): the biggest wallets, each opened like a portfolio, and every move over $100,000 in a subnet's token
// ("Only subnets"). For members: joinswarm.ai/whales shows them this, and everyone else whales/page.tsx. Its numbers
// come after it (lib/hub/sources-desk.ts).
export default function Whales({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh">
      <DeskFirst page="whales" />
      <GammaBarTop links={links} live here="whales" />
      <main>
        <div className="sn-in">
          <header className="tm-title">
            <h1>Whale Watch</h1>
            <MemberTabs links={links} here="whales" />
          </header>
          <WhalesDesk base={links.subnets} />
          <SiteFoot links={links}>
            From the Bittensor chain, at today&rsquo;s prices.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

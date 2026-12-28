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
import TrendDesk from "../_components/TrendDesk";
import "../_components/trending.css";

// Trending (Jesus, Dec 28, 2026: "You know how pump fun has a new pairs screen? Or like a trending tab? We definitely need
// one of those"; "Live trades should be by the trending tab"): the subnets that moved over 5% in an hour, in TAO, every trade as
// its block arrives, and the newest subnets. For members:
// joinswarm.ai/trending shows them this, and everyone else trending/page.tsx. Its numbers come after it (sources-desk.ts).
export default function Trending({ links }: { links: HubLinks }) {
  return (
    <div className="gam sn wh trp">
      <DeskFirst page="trending" />
      <GammaBarTop links={links} here="trending" />
      <main>
        <header className="sn-top wh-hero">
          <h1>Trending</h1>
          <MemberTabs links={links} here="trending" />
        </header>
        <div className="sn-in">
          <TrendDesk base={links.subnets} />
          <details className="hr">
            <summary>How to read this</summary>
            <dl className="sf-why">
              <div><dt>Over 5% in an hour</dt><dd>The subnet&rsquo;s price in TAO rose or fell more than 5% within one hour. The newest move is on top.</dd></div>
              <div><dt>Earlier today</dt><dd>The move is over. The number is the biggest change it reached.</dd></div>
              <div><dt>Live trades</dt><dd>Every purchase and sale of a subnet&rsquo;s token, as its block arrives.</dd></div>
              <div><dt>New subnets</dt><dd>The latest ones registered on Bittensor, newest first. The change is over the past day, or since trading opened when it is younger.</dd></div>
              <div><dt>Candles</dt><dd>The past 24 hours, one candle an hour.</dd></div>
              <div><dt>Score</dt><dd>Trade or hold, out of 100. 60 and over is a long-term hold, under 40 a trade.</dd></div>
            </dl>
          </details>
          <footer className="ga-foot">
            <p>{DISCLAIMER} From the Bittensor chain.</p>
            <a href={links.hub}>Swarm hub</a>
          </footer>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

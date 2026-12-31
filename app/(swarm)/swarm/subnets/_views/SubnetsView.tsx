import { HOLD_FROM, MIXED_FROM, SCORE_PARTS, VERDICTS } from "@/lib/hub/holdScore";
import type { HubLinks } from "@/lib/hub/links";
import { REVENUE_URL } from "@/lib/hub/revenue";
import DeskFirst from "../../_member/DeskFirst";
import SiteFoot from "../../_member/SiteFoot";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import NetDesk from "../_components/NetDesk";
import SubnetLife from "../_components/SubnetLife";
import "../_components/subnets.css";
import "../../whales/_components/whales.css";
import "../_components/nets.css";

// Every subnet for members (Jesus, Dec 30, 2026: the hub's screener, All subnets and Trade or Hold in one table, the same
// numbers as the Terminal's): joinswarm.ai/subnets opens it on the prices and /subnets/scores on the score. Everyone else has
// ../page.tsx and ../scores/page.tsx. Its numbers come after it (lib/hub/sources-desk.ts), so none is in this page.
export default function SubnetsView({ links, first }: { links: HubLinks; first: "prices" | "score" }) {
  return (
    <div className="gam sn dk nbp">
      <DeskFirst page="subnets" />
      <GammaBarTop links={links} live here="subnets" title="Subnets" />
      <main>
        <div className="sn-in">
          <NetDesk base={links.subnets} first={first} />
          <details className="hr so-how">
            <summary>How the score works</summary>
            <dl className="sf-why">
              {SCORE_PARTS.map((p) => (
                <div key={p.key}><dt>{p.label}: {p.off === undefined ? `up to ${p.max}` : p.off ? `+${p.max} to ${p.off}` : `+${p.max}`} points</dt><dd>{p.rule}</dd></div>
              ))}
              <div><dt>{VERDICTS.hold}</dt><dd>{HOLD_FROM} points or more, and down less than 40% in 90 days.</dd></div>
              <div><dt>{VERDICTS.mixed}</dt><dd>{MIXED_FROM} to {HOLD_FROM - 1} points.</dd></div>
              <div><dt>{VERDICTS.trade}</dt><dd>Under {MIXED_FROM} points: more a token to trade than to keep.</dd></div>
              <div><dt>{VERDICTS.high}</dt><dd>Fewer than 1,000 TAO in its market, so it is hard to sell without moving the price, or it is one of the next five Bittensor would remove.</dd></div>
            </dl>
          </details>
          <SiteFoot links={links}>
            Revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a>, the rest from the Bittensor chain and Hyperliquid.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

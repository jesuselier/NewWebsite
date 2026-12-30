import { HOLD_FROM, MIXED_FROM, ON_TOP, SCORE_PARTS, VERDICTS, type BoardRow } from "@/lib/hub/holdScore";
import type { HubLinks } from "@/lib/hub/links";
import { REVENUE_URL } from "@/lib/hub/revenue";
import KeepFresh from "../../_member/KeepFresh";
import MemberTabs from "../../_member/MemberTabs";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import ScoreBoard from "../_components/ScoreBoard";
import SubnetLife from "../_components/SubnetLife";
import SubnetTabs from "../_components/SubnetTabs";
import "../_components/subnets.css";
import SiteFoot from "../../_member/SiteFoot";

// Trade or hold (Jesus, Dec 28, 2026: "some sort of score on whether or not it's a coin you should trade vs a long term
// hold coin", "easily compare subnets scores, next to each other the different metrics"): every subnet's score and its
// readings, in color. For members: joinswarm.ai/subnets/scores shows them this, and everyone else ../scores/page.tsx.
export default function Scores({ rows, through, taoUsd, links, at, soon }: { rows: BoardRow[]; through: string; taoUsd: number | null; links: HubLinks; at: number; soon: boolean }) {
  return (
    <div className="gam sn">
      <GammaBarTop links={links} here="subnets" title="Trade or Hold" />
      <main>
        <header className="sn-top sn-mb">
          <h1>Trade or Hold?</h1>
          <p>Every Bittensor subnet, scored out of 100 on what matters if you hold its token for years.</p>
          <MemberTabs links={links} here="scores" />
          <SubnetTabs base={links.subnets} here="scores" member phone />
        </header>
        <div className="sn-in">
          {rows.length ? <ScoreBoard rows={rows} base={links.subnets} taoUsd={taoUsd} /> : <p className="sg-none">The Bittensor chain isn&rsquo;t answering right now. Please try again in a few minutes.</p>}
          <details className="hr so-how">
            <summary>How the score works</summary>
            <dl className="sf-why">
              {SCORE_PARTS.filter((p, i) => !ON_TOP.includes(p.key) || rows.some((r) => r.cells[i].x !== null)).map((p) => (
                <div key={p.key}><dt>{p.label}: {p.off === undefined ? `up to ${p.max}` : p.off ? `+${p.max} to ${p.off}` : `+${p.max}`} points</dt><dd>{p.rule}</dd></div>
              ))}
              <div><dt>{VERDICTS.hold}</dt><dd>{HOLD_FROM} points or more, and down less than 40% in 90 days.</dd></div>
              <div><dt>{VERDICTS.mixed}</dt><dd>{MIXED_FROM} to {HOLD_FROM - 1} points.</dd></div>
              <div><dt>{VERDICTS.trade}</dt><dd>Under {MIXED_FROM} points: more a token to trade than to keep.</dd></div>
              <div><dt>{VERDICTS.high}</dt><dd>Fewer than 1,000 TAO in its market, so it is hard to sell without moving the price, or it is one of the next five Bittensor would remove.</dd></div>
            </dl>
          </details>
          <SiteFoot links={links}>
            Revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a> through {through}, the rest from the Bittensor chain.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife />
      <KeepFresh at={at} soon={soon} />
    </div>
  );
}

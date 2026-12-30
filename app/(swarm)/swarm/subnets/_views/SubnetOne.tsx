import type { HubLinks } from "@/lib/hub/links";
import { REVENUE_URL } from "@/lib/hub/revenue";
import type { MemberSubnetView, SubnetPageView } from "@/lib/hub/sources-subnet-pages";
import { sameNameAsUs } from "@/lib/hub/subnetPages";
import { monthDay } from "@/lib/hub/subnetView";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import KeepFresh from "../../_member/KeepFresh";
import MembersOnly from "../../_member/MembersOnly";
import SignedIn from "../../_member/SignedIn";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import CandleChart from "../_components/CandleChart";
import Finder from "../_components/Finder";
import LatestNews from "../_components/LatestNews";
import Logo from "../_components/Logo";
import PriceNow from "../_components/PriceNow";
import SubnetDay from "../_components/SubnetDay";
import SubnetFacts from "../_components/SubnetFacts";
import SubnetLife from "../_components/SubnetLife";
import SubnetTiles from "../_components/SubnetTiles";
import SubnetVideos from "../_components/SubnetVideos";
import Wallets from "../_components/Wallets";
import "../_components/subnets.css";
import SiteFoot from "../../_member/SiteFoot";
import OpenOn from "../../terminal/_components/OpenOn";

/**
 * One subnet's page. `view` is what anyone may read; `member` (the members' address only, Dec 28, 2026) adds its score,
 * its readings, its team's latest posts and its biggest wallets. Without it the page says what members see there and holds none of it.
 * `soon`: made of old readings (lib/hub/cached.ts), so a member's asks for the next copy.
 */
export default function SubnetOne({ view, member, links, renderedAt, soon }: { view: SubnetPageView; member?: MemberSubnetView; links: HubLinks; renderedAt: number; soon?: boolean }) {
  const { story } = view;
  const miners = member?.facts.find((f) => f.key === "miners");
  const tiles = member?.tiles ?? view.tiles;
  const linkRow = view.links.length ? (
    <ul className="sp-links" aria-label={`${view.name} links`}>
      {view.links.map((l) => (
        <li key={l.label}>
          <a className="btn-out" href={l.href} target="_blank" rel="noopener nofollow">{l.label}</a>
        </li>
      ))}
    </ul>
  ) : null;
  return (
    <div className="gam sn">
      <GammaBarTop links={links} live here="subnets" />
      <main className="sp" data-dir={view.up ? "up" : "dn"}>
        <div className="sn-in">
          <div className="sp-nav">
            <a className="sp-back" href={links.subnets}>All subnets</a>
            {member ? <span><OpenOn n={view.n} name={view.name} base={links.subnets}>Terminal</OpenOn><Finder base={links.subnets} keep={{ n: view.n, name: view.name, side: "a" }} label="Compare" /></span> : null}
          </div>
          <header className="sp-top">
            <Logo netuid={view.n} name={view.name} logo={view.logo} size={72} eager />
            <div className="sp-id">
              <h1>{view.name}</h1>
              <p>Bittensor subnet {view.n}</p>
              {sameNameAsUs(view.name) ? <p>Not the Swarm trading group. Another project with the same name.</p> : null}
            </div>
            <PriceNow netuid={view.n} server={view.server} opens={view.opens} />
            {story ? <p className="sp-line">{story.line}</p> : view.about ? <p className="sp-line theirs">&ldquo;{view.about}&rdquo; <i>In the team&rsquo;s own words</i></p> : null}
          </header>
          <CandleChart netuid={view.n} name={view.name} usd={view.chart.usd} tao={view.chart.tao} opens={view.opens} server={view.server} since={view.sinceDay} openDay={view.openDay} />
          <SubnetDay netuid={view.n} usd={view.chart.usd} tao={view.chart.tao} server={view.server} side={member?.side ?? null} />
          <SubnetTiles tiles={miners ? [...tiles, { label: miners.label, text: miners.value.join(""), watch: miners.tone === "risk", note: miners.note.join("").replace(/\.$/, "") }] : tiles} taoUsd={view.server.taoUsd} />
          {member && (member.facts.length || member.score) ? <SubnetFacts netuid={view.n} name={view.name} score={member.score} scores={`${links.subnets}/scores`} facts={member.facts} server={view.server} /> : null}
          {member ? <LatestNews n={view.n} first={member.news} /> : null}
          {member ? <Wallets rows={member.wallets} top={member.top} price={view.server.tao} net={{ n: view.n, name: view.name, logo: view.logo }} unlock={member.unlock} late={member.late} taoUsd={view.server.taoUsd} /> : <MembersOnly show="subnet" name={view.name} links={links} back={`${links.subnets}/${view.slug}`} renderedAt={renderedAt} />}
          {story || linkRow ? (
            <section className="sy" aria-label={`More about ${view.name}`}>
              {linkRow}
              {view.code ? <p className="sp-code">Code last changed {monthDay(view.code[0] * 1000)}</p> : null}
              {story ? (
                <details className="hr">
                  <summary><h2>What is {view.name}?</h2></summary>
                  <dl className="sf-why">
                    <div><dt>What it does</dt><dd>{story.what}</dd></div>
                    {story.who ? <div><dt>Who uses it</dt><dd>{story.who}</dd></div> : null}
                    {story.earn ? <div><dt>Who gets paid</dt><dd>{story.earn}</dd></div> : null}
                    {story.money ? <div><dt>How it makes money</dt><dd>{story.money}</dd></div> : null}
                    {story.team ? <div><dt>Who runs it</dt><dd>{story.team}</dd></div> : null}
                  </dl>
                </details>
              ) : null}
            </section>
          ) : null}
          {story?.videos ? <SubnetVideos name={view.name} videos={story.videos} /> : null}
          <nav className="sp-next" aria-label="Next subnets by size">
            {view.near.map((x) => (
              <a key={x.n} href={`${links.subnets}/${x.slug}`}>
                <Logo netuid={x.n} name={x.name} logo={x.logo} size={32} />
                <span><i>{x.place}</i><b>{x.name}</b></span>
              </a>
            ))}
          </nav>
          <SiteFoot links={links}>
            Prices from the Bittensor chain and Hyperliquid{member ? <>, revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a></> : null}.
          </SiteFoot>
        </div>
      </main>
      {member ? <KeepFresh at={view.server.at} soon={soon} /> : <SignedIn />}
      <SubnetLife live />
    </div>
  );
}

import type { HubLinks } from "@/lib/hub/links";
import { newsSettings } from "@/lib/newsletter";
import { REVENUE_URL } from "@/lib/hub/revenue";
import type { MemberSubnetView, SubnetPageView } from "@/lib/hub/sources-subnet-pages";
import { sameNameAsUs, storyLinks } from "@/lib/hub/subnetPages";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import { DISCLAIMER } from "../../hub/_components/Footer";
import KeepFresh from "../../_member/KeepFresh";
import MembersOnly from "../../_member/MembersOnly";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import CandleChart from "../_components/CandleChart";
import Finder from "../_components/Finder";
import Logo from "../_components/Logo";
import Newsletter from "../_components/Newsletter";
import PriceNow from "../_components/PriceNow";
import SubnetFacts from "../_components/SubnetFacts";
import SubnetLife from "../_components/SubnetLife";
import SubnetTiles from "../_components/SubnetTiles";
import SubnetVideos from "../_components/SubnetVideos";
import Wallets from "../_components/Wallets";
import "../_components/subnets.css";

/**
 * One subnet's page. `view` is what anyone may read; `member` (the members' address only, Dec 28, 2026) adds its score,
 * its readings and its biggest wallets. Without it the page says what members see there and holds none of it.
 */
export default function SubnetOne({ view, member, links, renderedAt }: { view: SubnetPageView; member?: MemberSubnetView; links: HubLinks; renderedAt: number }) {
  const { story } = view;
  // on the live site only once Mailchimp's settings are there; a preview shows the box either way
  const news = process.env.VERCEL_ENV !== "production" || newsSettings(process.env) !== null;
  const miners = member?.facts.find((f) => f.key === "miners");
  const tiles = member?.tiles ?? view.tiles;
  const out = story ? storyLinks(story, view.links) : view.links;
  const linkRow = out.length ? (
    <ul className="sp-links" aria-label={`${view.name} links`}>
      {out.map((l) => (
        <li key={l.label}>
          <a className="btn-out" href={l.href} target="_blank" rel="noopener nofollow">{l.label}</a>
        </li>
      ))}
    </ul>
  ) : null;
  return (
    <div className="gam sn">
      <GammaBarTop links={links} here="subnets" />
      <main className="sp" data-dir={view.up ? "up" : "dn"}>
        <div className="sn-in">
          <div className="sp-nav">
            <a className="sp-back" href={links.subnets}>All subnets</a>
            {member ? <Finder base={links.subnets} keep={{ n: view.n, name: view.name, side: "a" }} label="Compare" /> : null}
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
          <SubnetTiles tiles={miners ? [...tiles, { label: miners.label, text: miners.value.join(""), watch: miners.tone === "risk", note: "" }] : tiles} taoUsd={view.server.taoUsd} />
          {member?.facts.length ? <SubnetFacts netuid={view.n} name={view.name} score={member.score} scores={`${links.subnets}/scores`} facts={member.facts} tiles={tiles} server={view.server} /> : null}
          {member ? <Wallets rows={member.wallets} top={member.top} price={view.server.tao} net={{ n: view.n, name: view.name, logo: view.logo }} unlock={member.unlock} taoUsd={view.server.taoUsd} /> : <MembersOnly show="subnet" name={view.name} links={links} back={`${links.subnets}/${view.slug}`} renderedAt={renderedAt} />}
          {story || linkRow ? (
            <section className="sy" aria-label={`More about ${view.name}`}>
              {linkRow}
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
          {news ? <Newsletter /> : null}
          <nav className="sp-next" aria-label="Next subnets by size">
            {view.near.map((x) => (
              <a key={x.n} href={`${links.subnets}/${x.slug}`}>
                <Logo netuid={x.n} name={x.name} logo={x.logo} size={32} />
                <span><i>{x.place}</i><b>{x.name}</b></span>
              </a>
            ))}
          </nav>
          <footer className="ga-foot">
            <p>{DISCLAIMER} Prices from the Bittensor chain and Hyperliquid{member ? <>, revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a></> : null}.</p>
            <a href={links.subnets}>All subnets</a>
          </footer>
        </div>
      </main>
      {member ? <KeepFresh at={view.server.at} /> : null}
      <SubnetLife live />
    </div>
  );
}

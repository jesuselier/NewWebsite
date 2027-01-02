import { linkRow } from "@/lib/hub/glance";
import type { HubLinks } from "@/lib/hub/links";
import type { SubnetPageView } from "@/lib/hub/sources-subnet-pages";
import { sameNameAsUs } from "@/lib/hub/subnetPages";
import { monthDay } from "@/lib/hub/subnetView";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import MembersOnly from "../../_member/MembersOnly";
import SignedIn from "../../_member/SignedIn";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import CandleChart from "../_components/CandleChart";
import LinkIcons, { LinkSprite } from "../_components/LinkIcons";
import Logo from "../_components/Logo";
import PriceNow from "../_components/PriceNow";
import SubnetDay from "../_components/SubnetDay";
import SubnetLife from "../_components/SubnetLife";
import SubnetTiles from "../_components/SubnetTiles";
import SubnetVideos from "../_components/SubnetVideos";
import "../_components/subnets.css";
import "../_components/one.css";
import "../../_member/desk.css";
import SiteFoot from "../../_member/SiteFoot";

/**
 * One subnet's page for anyone, laid out like a member's (SubnetDesk.tsx, Dec 31, 2026): the name, the price and the
 * links in one line, the chart with its numbers beside it. It says what members see there and holds none of it.
 */
export default function SubnetOne({ view, links, renderedAt }: { view: SubnetPageView; links: HubLinks; renderedAt: number }) {
  const { story } = view;
  const told = story ? (
    <dl>
      <div><dt>What it does</dt><dd>{story.what}</dd></div>
      {story.who ? <div><dt>Who uses it</dt><dd>{story.who}</dd></div> : null}
      {story.earn ? <div><dt>Who gets paid</dt><dd>{story.earn}</dd></div> : null}
      {story.money ? <div><dt>How it makes money</dt><dd>{story.money}</dd></div> : null}
      {story.team ? <div><dt>Who runs it</dt><dd>{story.team}</dd></div> : null}
    </dl>
  ) : null;
  const code = view.code ? <p>Code last changed {monthDay(view.code[0] * 1000)}</p> : null;
  return (
    <div className="gam sn dk nd nf">
      <GammaBarTop links={links} live here="subnets" />
      <main data-dir={view.up ? "up" : "dn"}>
        <div className="sn-in">
          <LinkSprite />
          <header className="nd-top">
            <a className="nd-back" href={links.subnets} aria-label="All subnets" />
            <Logo netuid={view.n} name={view.name} logo={view.logo} size={48} eager />
            <div className="nd-id">
              <h1>{view.name}</h1>
              <p>Bittensor subnet {view.n}</p>
            </div>
            <PriceNow netuid={view.n} server={view.server} opens={view.opens} />
            {view.links.length ? <div className="nd-go"><LinkIcons links={linkRow(view.links)} name={view.name} /></div> : null}
            {story ? <p className="nd-line">{story.line}</p> : view.about ? <p className="nd-line">&ldquo;{view.about}&rdquo;</p> : null}
            {sameNameAsUs(view.name) ? <p className="nd-line">Not the Swarm trading group. Another project with the same name.</p> : null}
          </header>
          <div className="nd-g">
            <div className="nd-chart">
              <CandleChart netuid={view.n} name={view.name} usd={view.chart.usd} tao={view.chart.tao} opens={view.opens} server={view.server} since={view.sinceDay} openDay={view.openDay} />
            </div>
            {view.tiles.length ? (
              <section className="nd-stats" aria-label="Numbers">
                <SubnetTiles netuid={view.n} tiles={view.tiles} server={view.server} />
                <SubnetDay netuid={view.n} usd={view.chart.usd} tao={view.chart.tao} server={view.server} side={null} />
              </section>
            ) : null}
            <MembersOnly show="subnet" name={view.name} links={links} back={`${links.subnets}/${view.slug}`} renderedAt={renderedAt} />
            {told || code ? (
              <section className="nd-card nf-wide" aria-labelledby="nf-about">
                <h2 id="nf-about">About {view.name}</h2>
                {told}
                {code}
              </section>
            ) : null}
            {told ? (
              <details className="nd-card nf-fold">
                <summary>What is {view.name}?</summary>
                {told}
                {code}
              </details>
            ) : null}
            {story?.videos ? <SubnetVideos name={view.name} videos={story.videos} /> : null}
          </div>
          <nav className="nd-next" aria-label="Next subnets by size">
            {view.near.map((x) => (
              <a key={x.n} href={`${links.subnets}/${x.slug}`}>
                <Logo netuid={x.n} name={x.name} logo={x.logo} size={32} />
                <b>{x.name}</b><i>{x.place}</i>
              </a>
            ))}
          </nav>
          <SiteFoot links={links}>
            Prices from the Bittensor chain and Hyperliquid.
          </SiteFoot>
        </div>
      </main>
      <SignedIn />
      <SubnetLife live />
    </div>
  );
}

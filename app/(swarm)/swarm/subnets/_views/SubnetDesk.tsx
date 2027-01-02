import type { HubLinks } from "@/lib/hub/links";
import { linkRow } from "@/lib/hub/glance";
import { pageNews } from "@/lib/hub/news";
import { REVENUE_URL } from "@/lib/hub/revenue";
import type { MemberSubnetView } from "@/lib/hub/sources-subnet-pages";
import { sameNameAsUs } from "@/lib/hub/subnetPages";
import { monthDay } from "@/lib/hub/subnetView";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import KeepFresh from "../../_member/KeepFresh";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import { NetStar } from "../../whales/_components/bits";
import CandleChart from "../_components/CandleChart";
import Finder from "../_components/Finder";
import LatestNews from "../_components/LatestNews";
import LinkIcons, { LinkSprite } from "../_components/LinkIcons";
import Logo from "../_components/Logo";
import NetRooms, { type Room } from "../_components/NetRooms";
import PriceNow from "../_components/PriceNow";
import SubnetDay from "../_components/SubnetDay";
import SubnetFacts from "../_components/SubnetFacts";
import SubnetLife from "../_components/SubnetLife";
import SubnetTiles from "../_components/SubnetTiles";
import SubnetVideos from "../_components/SubnetVideos";
import Wallets from "../_components/Wallets";
import "../_components/subnets.css";
import "../../whales/_components/whales.css";
import "../_components/one.css";
import "../../_member/desk.css";
import SiteFoot from "../../_member/SiteFoot";
import OpenOn from "../../terminal/_components/OpenOn";

/**
 * One subnet's page as a Swarm member sees it (Dec 31, 2026: "where the non-terminal information shows up, how it's
 * presented for mobile, desktop"): the name, the price and the ways on in one line, the chart with its numbers beside it,
 * the score beside the team's news, the wallets beside their unlocks. A phone has the chart and one switch under it.
 * Everyone else's page is SubnetOne.tsx. `soon`: made of old readings (lib/hub/cached.ts), so it asks for the next copy.
 */
export default function SubnetDesk({ view, links, soon }: { view: MemberSubnetView; links: HubLinks; soon?: boolean }) {
  const { story } = view;
  const miners = view.facts.find((f) => f.key === "miners");
  const tiles = miners ? [...view.tiles, { label: miners.label, text: miners.value.join(""), watch: miners.tone === "risk", note: miners.note.join("").replace(/\.$/, "") }] : view.tiles;
  const scored = view.facts.length > 0 || view.score !== null;
  const told = story !== null || view.code !== null;
  // one that doesn't trade yet has no numbers
  const rooms: Room[] = tiles.length ? ["stats"] : [];
  if (scored) rooms.push("score");
  if (view.news && pageNews(view.news).length) rooms.push("news");
  if (view.wallets.length || view.late) rooms.push("wallets");
  if (told) rooms.push("about");
  return (
    <div className="gam sn wh dk nd">
      <GammaBarTop links={links} live here="subnets" back="Subnets" />
      <main data-dir={view.up ? "up" : "dn"}>
        <div className="sn-in">
          <LinkSprite />
          <header className="nd-top">
            <a className="nd-back" href={links.subnets} aria-label="All subnets" />
            <Logo netuid={view.n} name={view.name} logo={view.logo} size={48} eager />
            <div className="nd-id">
              <h1>{view.name}</h1>
              <p>SN{view.n}{sameNameAsUs(view.name) ? ". Not the Swarm trading group" : null}</p>
            </div>
            <NetStar n={view.n} name={view.name} />
            <PriceNow netuid={view.n} server={view.server} opens={view.opens} />
            <div className="nd-go">
              {view.links.length ? <LinkIcons links={linkRow(view.links)} name={view.name} /> : null}
              {/* one that doesn't trade yet has nothing to compare, and no chart there */}
              {view.server.tao !== null ? <Finder base={links.subnets} keep={{ n: view.n, name: view.name, side: "a" }} label="Compare" /> : null}
              {view.server.tao !== null ? <OpenOn n={view.n} name={view.name} base={links.subnets} className="btn-out nd-term">Terminal</OpenOn> : null}
            </div>
            {story ? <p className="nd-line">{story.line}</p> : view.about ? <p className="nd-line">&ldquo;{view.about}&rdquo;</p> : null}
          </header>
          <div className="nd-g">
            <div className="nd-chart">
              <CandleChart netuid={view.n} name={view.name} usd={view.chart.usd} tao={view.chart.tao} opens={view.opens} server={view.server} since={view.sinceDay} openDay={view.openDay} />
            </div>
            <NetRooms rooms={rooms}>
              {tiles.length ? (
                <section className="nd-stats" data-room="stats" aria-label="Numbers">
                  <SubnetTiles netuid={view.n} tiles={tiles} server={view.server} />
                  <SubnetDay netuid={view.n} usd={view.chart.usd} tao={view.chart.tao} server={view.server} side={view.side} />
                </section>
              ) : null}
              {scored ? <SubnetFacts netuid={view.n} score={view.score} scores={`${links.subnets}/scores`} facts={view.facts} server={view.server} /> : null}
              <LatestNews n={view.n} first={view.news} locks={view.locks} />
              <Wallets rows={view.wallets} top={view.top} net={{ n: view.n, name: view.name, logo: view.logo }} unlock={view.unlock} late={view.late} server={view.server} />
              {told ? (
                <section className="nd-about" data-room="about" aria-labelledby="nd-about">
                  <div className="nd-card">
                    <h2 id="nd-about">About {view.name}</h2>
                    {story ? (
                      <dl>
                        <div><dt>What it does</dt><dd>{story.what}</dd></div>
                        {story.who ? <div><dt>Who uses it</dt><dd>{story.who}</dd></div> : null}
                        {story.earn ? <div><dt>Who gets paid</dt><dd>{story.earn}</dd></div> : null}
                        {story.money ? <div><dt>How it makes money</dt><dd>{story.money}</dd></div> : null}
                        {story.team ? <div><dt>Who runs it</dt><dd>{story.team}</dd></div> : null}
                      </dl>
                    ) : null}
                    {view.code ? <p>Code last changed {monthDay(view.code[0] * 1000)}</p> : null}
                  </div>
                  {story?.videos ? <SubnetVideos name={view.name} videos={story.videos} /> : null}
                </section>
              ) : null}
            </NetRooms>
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
            Prices from the Bittensor chain and Hyperliquid, revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a>.
          </SiteFoot>
        </div>
      </main>
      <KeepFresh at={view.server.at} soon={soon} />
      <SubnetLife live />
    </div>
  );
}

import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { REVENUE_URL } from "@/lib/hub/revenue";
import { getSubnetPage, getSubnetPair, type SubnetPairView } from "@/lib/hub/sources-subnet-pages";
import { sameNameAsUs, slugNetuid, slugPair, storyLinks } from "@/lib/hub/subnetPages";
import { SWARM_ORIGIN } from "@/lib/swarm";
import GammaBarTop from "../../gamma/_components/GammaBarTop";
import { DISCLAIMER } from "../../hub/_components/Footer";
import SaleCta from "../../hub/_components/SaleCta";
import "../../hub/hub.css";
import "../../hub/viz-tokens.css";
import "../../gamma/_components/gamma.css";
import CandleChart from "../_components/CandleChart";
import Compare from "../_components/Compare";
import Finder from "../_components/Finder";
import Logo from "../_components/Logo";
import PriceNow from "../_components/PriceNow";
import SubnetFacts from "../_components/SubnetFacts";
import SubnetLife from "../_components/SubnetLife";
import SubnetTiles from "../_components/SubnetTiles";
import SubnetVideos from "../_components/SubnetVideos";
import Wallets from "../_components/Wallets";
import "../_components/subnets.css";

// One subnet: joinswarm.ai/subnets/64-chutes. The number decides the page; an address with an old name goes to the new
// one. Made on the first visit, then kept 10 minutes (ISR). None is made at build: a page throws when the chain does not
// answer, so the last good copy stays up, and in a build that would stop the whole site's deploy (Dec 27, 2026).
// Two numbers are two subnets side by side (joinswarm.ai/subnets/51-vs-64, Dec 27, 2026), kept out of search: there are
// ten thousand of them and each says what the two pages say.
export const revalidate = 600;
export const maxDuration = 60;

type Props = { params: Promise<{ slug: string }> };

const IMAGE = { url: "/brand/swarm/social/swarm-hub-og-2-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "Swarm data hub" };

export function generateStaticParams(): { slug: string }[] {
  return [];
}

async function load({ params }: Props) {
  const { slug } = await params;
  const n = slugNetuid(slug);
  return { slug, view: n === null ? null : await getSubnetPage(n) };
}

async function loadPair({ params }: Props): Promise<{ pair: [number, number]; view: SubnetPairView | null } | null> {
  const pair = slugPair((await params).slug);
  return pair && { pair, view: pair[0] === pair[1] ? null : await getSubnetPair(...pair) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const two = await loadPair(props);
  if (two?.view) {
    const { a, b } = two.view;
    const title = `${a.name} vs ${b.name}: Two Bittensor Subnets Side by Side | Swarm`;
    const description = `${a.name} next to ${b.name}: trade or hold score, revenue, inflation, price and who could sell.`;
    return { title, description, robots: { index: false, follow: true }, openGraph: { siteName: "Swarm", type: "website", title, description, images: [IMAGE] }, twitter: { card: "summary_large_image", creator: "@JesusMartinez", title, description, images: [IMAGE] } };
  }
  const { view } = await load(props);
  if (!view) return { title: "Subnet not found | Swarm", robots: { index: false } };
  const title = `${view.name} (Subnet ${view.n}): Price, Chart and What It Does | Swarm`;
  const description = view.story
    ? `${view.story.line} The ${view.name} token's live price, real candlestick chart and what the project does, in plain words.`
    : `${view.name} is Bittensor subnet ${view.n}. Its live price, real candlestick chart, market cap and volume.`;
  const url = `/subnets/${view.slug}`;
  // its own picture with the price now (api/hub/subnet/[netuid]/card); a new address every time this page is made, so
  // an app that keeps pictures by address shows the price of the day it was shared
  const image =
    view.server.tao !== null && view.server.taoUsd !== null
      ? { url: `/swarm/api/hub/subnet/${view.n}/card?t=${Math.floor(view.server.at / 60_000)}`, width: 1200, height: 630, type: "image/png", alt: `${view.name}, Bittensor subnet ${view.n}: its price and 30 days of candles` }
      : IMAGE;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: view.story !== null && !view.story.quiet, follow: true, "max-image-preview": "large" },
    openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title, description, url, images: [image] },
    twitter: { card: "summary_large_image", creator: "@JesusMartinez", title, description, images: [image] },
  };
}

function jsonLd(view: { n: number; name: string; slug: string; line: string | null }): string {
  const keep = structuredData["@graph"].filter((x) => x["@type"] === "WebSite" || x["@type"] === "Organization" || x["@type"] === "Person");
  const url = `${SWARM_ORIGIN}/subnets/${view.slug}`;
  const page = {
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: `${view.name}, Bittensor subnet ${view.n}`,
    ...(view.line ? { description: view.line } : {}),
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
  };
  const crumbs = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Swarm", item: `${SWARM_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: "Bittensor subnets", item: `${SWARM_ORIGIN}/subnets` },
      { "@type": "ListItem", position: 3, name: view.name, item: url },
    ],
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page, crumbs] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default async function SubnetPage(props: Props) {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  const two = await loadPair(props);
  if (two?.view) return <PairPage view={two.view} links={links} renderedAt={renderedAt} />;
  if (two) {
    if (two.pair[0] === two.pair[1]) permanentRedirect(`${links.subnets}/${two.pair[0]}`);
    notFound();
  }
  const { slug, view } = await load(props);
  if (!view) notFound();
  if (slug !== view.slug) permanentRedirect(`${links.subnets}/${view.slug}`);
  const { story } = view;
  const miners = view.facts.find((f) => f.key === "miners");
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
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...view, line: story?.line ?? null }) }} />
        <div className="sn-in">
          <div className="sp-nav">
            <a className="sp-back" href={links.subnets}>All subnets</a>
            <Finder base={links.subnets} keep={{ n: view.n, name: view.name, side: "a" }} label="Compare" />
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
          <SubnetTiles tiles={miners ? [...view.tiles, { label: miners.label, text: miners.value.join(""), watch: miners.tone === "risk", note: "" }] : view.tiles} taoUsd={view.server.taoUsd} />
          {view.facts.length ? <SubnetFacts netuid={view.n} name={view.name} score={view.score} scores={`${links.subnets}/scores`} facts={view.facts} tiles={view.tiles} server={view.server} /> : null}
          <Wallets rows={view.wallets} unlock={view.unlock} taoUsd={view.server.taoUsd} />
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
          <SaleCta renderedAt={renderedAt} join={links.join} />
          <nav className="sp-next" aria-label="Next subnets by size">
            {view.near.map((x) => (
              <a key={x.n} href={`${links.subnets}/${x.slug}`}>
                <Logo netuid={x.n} name={x.name} logo={x.logo} size={32} />
                <span><i>{x.place}</i><b>{x.name}</b></span>
              </a>
            ))}
          </nav>
          <footer className="ga-foot">
            <p>{DISCLAIMER} Prices from the Bittensor chain and Hyperliquid, revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a>.</p>
            <a href={links.subnets}>All subnets</a>
          </footer>
        </div>
      </main>
      <SubnetLife live />
    </div>
  );
}

function PairPage({ view, links, renderedAt }: { view: SubnetPairView; links: ReturnType<typeof hubLinks>; renderedAt: number }) {
  return (
    <div className="gam sn">
      <GammaBarTop links={links} here="subnets" />
      <main className="sn-in vs">
        <div className="sp-nav">
          <a className="sp-back" href={links.subnets}>All subnets</a>
        </div>
        <Compare base={links.subnets} a={view.a} b={view.b} moves={view.moves} size={view.size} know={view.know} taoUsd={view.taoUsd} />
        <SaleCta renderedAt={renderedAt} join={links.join} />
        <footer className="ga-foot">
          <p>{DISCLAIMER} Prices from the Bittensor chain and Hyperliquid, revenue from <a href={REVENUE_URL} target="_blank" rel="noopener nofollow">taopill</a>.</p>
          <a href={links.subnets}>All subnets</a>
        </footer>
      </main>
      <SubnetLife live />
    </div>
  );
}

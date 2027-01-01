import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { taoOf, tau, usd as dollarsText } from "@/lib/hub/burns";
import { orbitOf } from "@/lib/hub/charts/taoArt";
import { gammaUsd } from "@/lib/hub/gamma";
import { hubLinks } from "@/lib/hub/links";
import { getBurnsHead } from "@/lib/hub/sources-burns";
import { getGamma } from "@/lib/hub/sources-gamma";
import { getNarratives } from "@/lib/hub/sources-narratives";
import { getPrice } from "@/lib/hub/sources-price";
import { getSubnetOverview } from "@/lib/hub/sources-subnet-pages";
import { SWARM_ORIGIN } from "@/lib/swarm";
import MembersOnly from "../_member/MembersOnly";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import ExchangesSection from "../hub/_components/ExchangesSection";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../hub/charts-exchanges.css";
import "../gamma/_components/gamma.css";
import SubnetLife from "../subnets/_components/SubnetLife";
import "../subnets/_components/subnets.css";
import Narratives from "./_components/Narratives";
import PriceHero from "./_components/PriceHero";
import SubnetPrices from "./_components/SubnetPrices";
import TaoChart from "./_components/TaoChart";
import "./_components/price.css";
import KeepFresh from "../_member/KeepFresh";
import SiteFoot from "../_member/SiteFoot";

// The free price page: joinswarm.ai/bittensor (a host rewrite in next.config.ts; the front page until Dec 30, 2026), /swarm/price on Vercel preview deployments
// (Jesus, Dec 28, 2026: "Maybe just have the page be a general Bittensor price watch kind of vibe and the rest of the info
// gated into the swarm subscription / So people can check burns gamma and Bittensor price which are general things";
// "I'd want the Bittensor price watch to look like the gamma, burn pages / Design wise"; "Track AI Crypto market cap as a
// whole / Against other narratives maybe"; design-lab/landing/HUB-NOTES.md "Dec 28, 2026"). Nothing here is a member's.
// ISR at ten minutes, the shortest of the entries it reads; the browser follows the price from the hub's live feed, and
// a page left open asks for its newer copy: "past 24 hours" counted from the day before it was opened (Jan 1, 2027).
export const revalidate = 600;
export const maxDuration = 60;

const TITLE = "Bittensor Price Today: TAO Price, Chart and Subnets | Swarm";
const DESCRIPTION =
  "The Bittensor (TAO) price today with candlestick charts, market cap, the biggest subnets, and how AI crypto is doing against memecoins, DeFi and the rest.";
const KEYWORDS = "Bittensor price, TAO price, Bittensor price today, TAO chart, Bittensor market cap, AI crypto market cap, crypto narratives";

export async function generateMetadata(): Promise<Metadata> {
  // its own picture with the price now (api/hub/tao/card), at a new address every time this page is made, so an app that
  // keeps pictures by address shows the price of the day it was shared
  const price = await getPrice();
  const image = { url: `/swarm/api/hub/tao/card?t=${Math.floor((price?.at ?? 0) / 60_000)}`, width: 1200, height: 630, type: "image/png", alt: "The Bittensor (TAO) price and 30 days of candles" };
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/bittensor" },
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/bittensor", images: [image] },
    twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [image] },
  };
}

/** Site name, organisation and founder from the pitch's own structured data, plus this page. */
function jsonLd(at: number): string {
  const keep = structuredData["@graph"]
    .filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person")
    .map((n) => (n["@type"] === "WebSite" ? { ...n, alternateName: [...(n.alternateName ?? []), "Swarm Data Hub"] } : n));
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/bittensor#webpage`,
    url: `${SWARM_ORIGIN}/bittensor`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    about: [{ "@type": "Thing", name: "Bittensor", sameAs: "https://www.bittensor.com/" }],
    mentions: [{ "@type": "Thing", name: "TAO" }, { "@type": "Thing", name: "Bittensor subnets" }],
    keywords: KEYWORDS,
    dateModified: new Date(at).toISOString(),
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

/** "Dec 28, 12:15 AM ET". */
const when = (ms: number): string => `${new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" })} ET`;

export default async function PricePage() {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  const [view, narr, subnets, burns, gamma] = await Promise.all([
    getPrice(),
    getNarratives(),
    getSubnetOverview(),
    getBurnsHead().catch(() => null),
    getGamma().catch(() => null),
  ]);
  const burned = burns ? taoOf(burns.head.burned) : null;
  return (
    <div className="gam sn pr" data-day={view && view.usd < view.ago.day ? "dn" : "up"}>
      <GammaBarTop links={links} live here="price" />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(view?.at ?? renderedAt) }} />
        {view ? (
          <PriceHero view={view} orbit={orbitOf(subnets.items.map((x) => ({ n: x.n, cap: x.cap, open: x.open, day: x.usd.sp[0]?.[2] ?? null })))} asOf={when(view.at)} />
        ) : (
          <header className="sn-top">
            <h1>Bittensor Price Today</h1>
            <p>The price isn&rsquo;t answering right now. Please try again in a few minutes.</p>
          </header>
        )}
        <div className="sn-in">
          <p className="ga-what">TAO is Bittensor&rsquo;s coin. Bittensor is a network of AI projects, and each project is a subnet with its own token.</p>
          {view ? (
            <section className="pr-sec" aria-labelledby="pr-chart">
              <div className="pr-head">
                <h2 id="pr-chart">TAO chart</h2>
              </div>
              <div className="pr-card">
                <TaoChart view={view} />
              </div>
            </section>
          ) : null}
          {narr ? (
            <section className="pr-sec" aria-labelledby="pr-ai">
              <div className="pr-head">
                <h2 id="pr-ai">AI crypto market cap</h2>
              </div>
              <div className="pr-card">
                <Narratives book={narr} />
              </div>
              {/* a reading older than two days says so: CoinMarketCap has not answered, and this is the last one kept */}
              {renderedAt - narr.at > 2 * 86_400_000 ? <p className="pr-src">As of {when(narr.at)}</p> : null}
            </section>
          ) : null}
          <SubnetPrices view={subnets} base={links.subnets} />
          {burned !== null || gamma ? (
            <div className="pr-pair">
              {burned !== null ? (
                <a className="pr-card pr-go" href={links.burns} data-go="burns">
                  <h2>TAO burned</h2>
                  <b>{tau(burned, 0)} <small>TAO</small></b>
                  <span>{view ? `${dollarsText(burned * view.usd)} taken out of supply` : "Taken out of supply"}</span>
                </a>
              ) : null}
              {gamma ? (
                <a className="pr-card pr-go" href={links.gamma} data-go="gamma">
                  <h2>Gamma bought</h2>
                  <b>{tau(gamma.tao, 0)} <small>TAO</small></b>
                  <span>{gammaUsd(gamma.bought)} paid ahead for subnets&rsquo; services</span>
                </a>
              ) : null}
            </div>
          ) : null}
          <ExchangesSection />
          <MembersOnly show="hub" links={links} back={links.portfolio} renderedAt={renderedAt} />
          <SiteFoot links={links}>
            Prices from Hyperliquid, the Bittensor chain and <a href="https://coinmarketcap.com/cryptocurrency-category/" target="_blank" rel="noopener nofollow">CoinMarketCap</a>.
          </SiteFoot>
        </div>
      </main>
      <SubnetLife live />
      {view ? <KeepFresh at={view.at} /> : null}
    </div>
  );
}

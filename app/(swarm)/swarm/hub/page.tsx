import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { PULSE_DEFINITIONS, WHALE_DEFINITIONS } from "@/lib/hub/definitions";
import { freshnessState } from "@/lib/hub/freshness";
import { hubLinks } from "@/lib/hub/links";
import { getBittensor, getBittensorNet, getFearGreed, getPulse, getWhales } from "@/lib/hub/sources";
import { SWARM_ORIGIN } from "@/lib/swarm";
import BittensorSection from "./_components/BittensorSection";
import Footer, { DISCLAIMER } from "./_components/Footer";
import HubClient from "./_components/HubClient";
import { FearGreed, PerpsPanel, Ticker } from "./_components/Pulse";
import SaleCta from "./_components/SaleCta";
import Section from "./_components/Section";
import Sidebar from "./_components/Sidebar";
import { LongShort, WhalePositions } from "./_components/Whales";
import "./hub.css";

// The Swarm data hub: joinswarm.ai/ (a host rewrite in next.config.ts), /swarm/hub on Vercel preview deployments.
// ISR: the HTML and its RSC payload are regenerated at most once a minute, in the background, from the cached sources
// in lib/hub/sources.ts; visitors never trigger a call to Hyperliquid, alternative.me or the Bittensor node themselves.
export const revalidate = 60;
// Seconds; a regeneration that also refreshes the hourly whale list and 150 accounts, or reads the Bittensor chain
// (35 s budget at most, about 4 s normally), stays well inside it.
export const maxDuration = 60;

const TITLE = "Swarm Data Hub: Market Pulse, Hyperliquid Whales and Bittensor Subnets";
const DESCRIPTION =
  "Free crypto data from Swarm: BTC, ETH, SOL, TAO and HYPE perp prices, funding and open interest, the largest Hyperliquid whale positions, and a Bittensor subnet screener.";
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "The Swarm wordmark and the words AI crypto trading beside one glowing gold hexagon in a dark honeycomb",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/", images: [OG_IMAGE] },
  twitter: { title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/** Site name and organisation from the pitch's own structured data (one source), plus this page. */
function jsonLd(): string {
  const keep = structuredData["@graph"].filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person");
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/#webpage`,
    url: `${SWARM_ORIGIN}/`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    about: { "@id": `${SWARM_ORIGIN}/#organization` },
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default async function HubPage() {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  const [pulse, whales, fng, bittensor, bittensorNet] = await Promise.all([
    getPulse(),
    getWhales(),
    getFearGreed(),
    getBittensor(),
    getBittensorNet(),
  ]);
  // One TAO price for the whole page: the Market pulse's Hyperliquid mark, also used for the Bittensor USD figures, but
  // only while the pulse is fresh (under 3 minutes old) at render. When Hyperliquid has not answered for longer, the
  // cached pulse is still served (stale, then Unavailable) and the Bittensor section falls back to the chain's own
  // oracle (labelled) or n/a, so an old Hyperliquid price never sits inside a fresh Bittensor panel.
  const taoCoin =
    pulse.ok && freshnessState("pulse", pulse.asOf, renderedAt) === "fresh" ? pulse.data.coins.find((c) => c.coin === "TAO") : undefined;
  const taoMark = taoCoin && taoCoin.available ? taoCoin.markPx : null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="hub" id="top">
        <Sidebar links={links} />
        <main className="main" id="main" data-rendered-at={renderedAt}>
          <Ticker pulse={pulse} renderedAt={renderedAt} />
          <div className="intro">
            <h1>Swarm data hub</h1>
            <p>Crypto market data from public sources, free to use. {DISCLAIMER}</p>
          </div>
          <Section
            id="pulse"
            index="01"
            title="Market pulse"
            line="Perpetual futures on Hyperliquid for five coins, and the crypto fear and greed index."
            definitions={PULSE_DEFINITIONS}
          >
            <PerpsPanel pulse={pulse} renderedAt={renderedAt} />
            <FearGreed fng={fng} renderedAt={renderedAt} />
          </Section>
          <Section
            id="whales"
            index="02"
            title="Whale tracker"
            line="The largest open positions among the 150 largest active accounts on Hyperliquid's public leaderboard."
            definitions={WHALE_DEFINITIONS}
          >
            <LongShort whales={whales} renderedAt={renderedAt} />
            <WhalePositions whales={whales} renderedAt={renderedAt} />
          </Section>
          <BittensorSection bittensor={bittensor} net={bittensorNet} taoMark={taoMark} renderedAt={renderedAt} />
          <SaleCta renderedAt={renderedAt} />
          <Footer links={links} />
        </main>
      </div>
      <HubClient renderedAt={renderedAt} />
    </>
  );
}

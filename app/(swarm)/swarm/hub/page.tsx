import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { WHALE_DEFINITIONS, bittensorDefinitions } from "@/lib/hub/definitions";
import { freshnessState } from "@/lib/hub/freshness";
import { hubLinks } from "@/lib/hub/links";
import { getBittensor, getBtHistory, getMarks, getPaths, getTaoCandles, getWhales } from "@/lib/hub/sources";
import { SWARM_ORIGIN } from "@/lib/swarm";
import BittensorSection from "./_components/BittensorSection";
import Footer from "./_components/Footer";
import HubClient from "./_components/HubClient";
import SaleCta from "./_components/SaleCta";
import Sidebar, { SECTIONS } from "./_components/Sidebar";
import { WhaleSection } from "./_components/Whales";
import "./hub.css";
import "./viz-tokens.css";
import "./charts-whales.css";
import "./charts-bittensor.css";
import "./stat-tiles.css";

// The Swarm data hub: joinswarm.ai/ (a host rewrite in next.config.ts), /swarm/hub on Vercel preview deployments.
// ISR: the HTML and its RSC payload are regenerated at most once a minute, in the background, from the cached sources
// in lib/hub/sources.ts; visitors never trigger a call to Hyperliquid or the Bittensor nodes themselves.
export const revalidate = 60;
// Seconds; a regeneration that also refreshes the hourly whale list and up to 165 accounts, reads the Bittensor chain
// (35 s budget at most, about 4 s normally) or the archive node's 30-day history (45 s at most, about 12 s normally),
// stays inside it: the sources load in parallel.
export const maxDuration = 60;

const TITLE = "Swarm Data Hub: Hyperliquid Whales and Bittensor Charts";
const DESCRIPTION =
  "Free crypto charts from Swarm: where the largest Hyperliquid accounts would be liquidated, whale long vs short and top traders, the TAO price, and Bittensor subnet history, emissions and deregistration.";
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

/**
 * The short-side hatch for forced colours and "more contrast" (viz-tokens.css: --viz-short-fill: url(#viz-hatch-short)),
 * drawn once per page. Never shown otherwise.
 */
function HatchDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        <pattern id="viz-hatch-short" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="#C25E53" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#111114" strokeWidth="2" />
        </pattern>
      </defs>
    </svg>
  );
}

export default async function HubPage() {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  const [marks, whales, paths, tao, bittensor, bthist] = await Promise.all([
    getMarks(),
    getWhales(),
    getPaths(),
    getTaoCandles(),
    getBittensor(),
    getBtHistory(),
  ]);
  // One TAO price for the whole page: Hyperliquid's TAO mark (hub-marks-v1), the TAO chart's "Now" and every USD
  // figure in the Bittensor section, but only while it is fresh (under 3 minutes old) at render. When Hyperliquid has
  // not answered for longer, the cached mark is still served to the TAO chart (stale, then n/a) and the Bittensor USD
  // figures fall back to the chain's own oracle (labelled) or n/a, so an old Hyperliquid price never sits inside a
  // fresh Bittensor panel.
  const taoCoin = marks.ok && freshnessState("marks", marks.asOf, renderedAt) === "fresh" ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  const taoMark = taoCoin ? taoCoin.markPx : null;
  // "Sources and method" in the footer: one line per source and a few one-line definitions, by section
  const method = [
    { title: SECTIONS[0].label, items: WHALE_DEFINITIONS },
    { title: SECTIONS[1].label, items: bittensorDefinitions() },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <HatchDefs />
      <div className="hub" id="top">
        <Sidebar links={links} />
        <main className="main" id="main" data-rendered-at={renderedAt}>
          {/* the title only: the disclaimer is in the footer and the sidebar */}
          <div className="intro">
            <h1>Swarm data hub</h1>
          </div>
          <WhaleSection whales={whales} paths={paths} renderedAt={renderedAt} />
          <BittensorSection bittensor={bittensor} tao={tao} marks={marks} bthist={bthist} taoMark={taoMark} renderedAt={renderedAt} />
          <SaleCta renderedAt={renderedAt} join={links.join} />
          <Footer links={links} method={method} />
        </main>
      </div>
      <HubClient renderedAt={renderedAt} />
    </>
  );
}

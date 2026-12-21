import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { heatViewScript } from "@/lib/hub/charts/bubbleView";
import { ATTENTION_DEFINITIONS, MARKET_DEFINITIONS, SENTIMENT_DEFINITIONS, bittensorDefinitions } from "@/lib/hub/definitions";
import { EXCHANGES_SECTION, EXCHANGE_DEFINITIONS } from "@/lib/hub/exchanges";
import { pageTaoMark } from "@/lib/hub/freshness";
import { hubLinks } from "@/lib/hub/links";
import { MACRO_DEFINITIONS } from "@/lib/hub/macro";
import { shownPx } from "@/lib/hub/market";
import { getBittensor, getBtHistory, getMarks, getRootConcentration, getTaoCandles } from "@/lib/hub/sources";
import { getBtNet } from "@/lib/hub/sources-net";
import { getAnnouncements } from "@/lib/hub/sources-discord";
import { getBtcDaily, preloadEthDaily } from "@/lib/hub/sources-sentiment";
import { preloadScreener, preloadShorts } from "@/lib/hub/sources-subnets";
import { getTrendReadings } from "@/lib/hub/sources-trend";
import { TREND_DEFINITIONS } from "@/lib/hub/trending";
import { SWARM_ORIGIN } from "@/lib/swarm";
import AttentionSection from "./_components/AttentionSection";
import BittensorSection from "./_components/BittensorSection";
import ExchangesSection from "./_components/ExchangesSection";
import Footer from "./_components/Footer";
import HubClient from "./_components/HubClient";
import SaleCta from "./_components/SaleCta";
import SentimentSection from "./_components/SentimentSection";
import Sidebar, { SECTIONS } from "./_components/Sidebar";
import "./hub.css";
import "./viz-tokens.css";
import "./charts-bittensor.css";
import "./charts-sentiment.css";
import "./charts-heatmap.css";
import "./charts-attention.css";
import "./charts-exchanges.css";
import "./stat-tiles.css";
import "./announce.css";

// The Swarm data hub: joinswarm.ai/ (a host rewrite in next.config.ts), /swarm/hub on Vercel preview deployments.
// ISR: the HTML and its RSC payload are regenerated at most once every 10 minutes, in the background, from the cached
// sources in lib/hub/sources.ts; visitors never trigger a call to Hyperliquid or the Bittensor nodes themselves.
// Dec 15, 2026: 600, was 60. Vercel's Hobby plan counts each regeneration's write (about 1.7 MB of HTML and 0.5 MB of
// RSC) against 200,000 ISR writes a month, and the team hit 100% (design-lab/landing/HUB-NOTES.md). Every Data Cache
// entry the render reads must be kept at least this long: Next lowers the page's revalidate to the shortest one it
// reads (unstable_cache in a prerender), so one entry at 300 s would make the page regenerate every 5 minutes. That
// includes the Discord announcements (lib/hub/sources-discord.ts, 60 s until Dec 16, 2026), read only where the bot
// token is set, so a build without it never shows theirs (tests/hub-cadence.test.mjs pins every entry at 600 s or
// longer).
// The prices keep moving every 5 s through the live endpoint (app/(swarm)/swarm/api/hub/live), which is not ISR.
export const revalidate = 600;
// Seconds; the sources load in parallel, so a regeneration takes as long as its slowest source. The Bittensor chain read
// has a 35 s budget (about 4 s normally), the archive node's 30-day history 45 s before the render (the hourly read 12
// to 25 s normally; block reads left running after it end by 55 s). The Trending panel reads its new prices (15 s
// at most, the rest after the render) and ETH's daily closes (hourly, 15 s at most, 30 with yesterday's key) alongside
// them too: started below, awaited in SentimentSection. (The whale path, up to 60 s when the hourly whale list was due, went with the whale read on Dec 15,
// 2026.)
export const maxDuration = 60;

// Search (Jesus, Dec 16, 2026: "Bittensor Analytics" or "Bittensor Subnet Analytics"): the phrase first, the brand last
// (HUB-NOTES, "Dec 16, 2026: SEO for Bittensor analytics"). One constant each, so the title tag, og, twitter and the
// JSON-LD WebPage always say the same thing; no cadence in either (tests/hub-seo.test.mjs)
const TITLE = "Bittensor Subnet Analytics and TAO Price | Swarm Data Hub";
const DESCRIPTION =
  "Free Bittensor analytics: TAO price, subnet screener and heatmap, stake flow, subnet shorts, emission share, supply and halving, plus trending subnets.";
// the JSON-LD WebPage's keywords (panel names and the two phrases only)
const KEYWORDS = "Bittensor analytics, Bittensor subnet analytics, TAO price, subnet screener, subnet heatmap, subnet shorts";
// The hub's own share card (Jesus, Dec 15, 2026: "Swarm Data Hub would be good"), rendered from
// design-lab/landing/hub-og/share-og.html by its render.mjs; /join keeps the pitch's card. A new file name, so X and
// other platforms that cache a card by its image URL fetch this one fresh.
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-hub-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm Data Hub: BTC sentiment and heatmap, TAO and Bittensor subnets, beside the glowing Swarm hexagon in a dark honeycomb",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  // Next merges metadata shallowly (node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md,
  // "Merging"): these two objects replace the layout's whole, so its site name, locale, type, card and creator are
  // repeated here (they were missing from the hub's head until Dec 16, 2026)
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/**
 * Site name, organisation and founder from the pitch's own structured data (one source), plus this page. The hub's copy
 * of the WebSite node adds "Swarm Data Hub" to its alternate names; the file itself, and so /join, stays as it is. The
 * page is about Bittensor (Dec 16, 2026), published by the organisation; dateModified is this render's time.
 */
function jsonLd(renderedAt: number): string {
  const keep = structuredData["@graph"]
    .filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person")
    .map((n) => (n["@type"] === "WebSite" ? { ...n, alternateName: [...(n.alternateName ?? []), "Swarm Data Hub"] } : n));
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/#webpage`,
    url: `${SWARM_ORIGIN}/`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    // Bittensor's identity for search engines: its official site, named here only (never read, never a link)
    about: [{ "@type": "Thing", name: "Bittensor", sameAs: "https://www.bittensor.com/" }],
    mentions: [
      { "@type": "Thing", name: "TAO" },
      { "@type": "Thing", name: "Bittensor subnets" },
      { "@type": "Thing", name: "Bitcoin" },
    ],
    keywords: KEYWORDS,
    dateModified: new Date(renderedAt).toISOString(),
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
  // the screener's 1H to 1D and logos start now; Screener.tsx awaits them (at most 8 s more) once the page's sources are in
  preloadScreener();
  // Subnet shorts (every open short on the chain); ShortsPanel awaits the same read
  preloadShorts();
  // the Staking panel's root concentration (hourly), read alongside the others
  const btrootRead = getRootConcentration();
  // Supply and Stake flow's day blocks (archive, kept for good) count back from the snapshot's block: read as soon as it is in
  const bittensorRead = getBittensor();
  const btnetRead = bittensorRead.then((b) => getBtNet(b.ok ? b.data.network.block : null));
  // Trending's prices about every 10 minutes over the last day, up to the snapshot's block; SentimentSection awaits the same read
  void bittensorRead.then((b) => getTrendReadings(b.ok ? b.data.network.block : null));
  // Bittensor announcements (Discord, every 10 minutes; none without the bot token or when Discord fails), with the rest
  const announceRead = getAnnouncements();
  // the ETH/BTC view's daily closes (hourly) start now; SentimentSection awaits the same read (React cache) once the
  // page's sources are in, so it never starts only then
  preloadEthDaily();
  const [marks, tao, bittensor, bthist, btc] = await Promise.all([
    getMarks(),
    getTaoCandles(),
    bittensorRead,
    getBtHistory(),
    getBtcDaily(),
  ]);
  const btroot = await btrootRead;
  const btnet = await btnetRead;
  const announcements = await announceRead;
  // One TAO price for the whole page: Hyperliquid's TAO price (hub-marks-v5: its mid, as the live mids, else its mark;
  // lib/hub/market.ts shownPx), the TAO chart's "Now" (the last one, at any age) and every USD figure in the Bittensor
  // section. The USD figures take the mark while it is under 3 minutes
  // old at render; older, the chain's own oracle when it has a price (labelled), else Hyperliquid's last mark, so a USD
  // figure never reads n/a while a price is known (Jesus, Dec 7, 2026: "they should always have data").
  const taoCoin = marks.ok ? marks.data.coins.find((c) => c.coin === "TAO") : undefined;
  const oracle = bittensor.ok ? bittensor.data.network.oracleTaoUsd : null;
  const taoMark = pageTaoMark(taoCoin && marks.ok ? { px: shownPx(taoCoin), asOf: marks.asOf } : null, oracle ? oracle.usd : null, renderedAt);
  // "Sources and method" in the footer: one line per source and a few one-line definitions, by section
  const method = [
    { title: SECTIONS[0].label, items: [...TREND_DEFINITIONS, ...SENTIMENT_DEFINITIONS, ...MACRO_DEFINITIONS, ...MARKET_DEFINITIONS] },
    // the section's heading, not its sidebar label (the sidebar and menu keep "Bittensor")
    { title: "Bittensor subnet analytics", items: bittensorDefinitions({ announcements: announcements.length > 0 }) },
    { title: SECTIONS[2].label, items: ATTENTION_DEFINITIONS },
    // its own constant, not an index into SECTIONS, so a section added or removed above never renames this group
    { title: EXCHANGES_SECTION.label, items: EXCHANGE_DEFINITIONS },
  ];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(renderedAt) }} />
      {/* before the panels: marks html[data-hv] with the heatmaps whose stored view is Bubbles, so the taller desktop
          field's height is held from the first paint (lib/hub/charts/bubbleView.ts heatViewScript) */}
      <script dangerouslySetInnerHTML={{ __html: heatViewScript() }} />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <HatchDefs />
      <div className="hub" id="top">
        <Sidebar links={links} />
        <main className="main" id="main" data-rendered-at={renderedAt}>
          {/* the title only: the disclaimer is in the footer and the sidebar. "Bittensor analytics" for search (Dec 16, 2026) */}
          <div className="intro">
            <h1>Swarm data hub: Bittensor analytics</h1>
          </div>
          <SentimentSection bittensor={bittensor} bthist={bthist} btc={btc} marks={marks} renderedAt={renderedAt} />
          <BittensorSection bittensor={bittensor} tao={tao} marks={marks} bthist={bthist} btroot={btroot} btnet={btnet} btc={btc} taoMark={taoMark} announcements={announcements} renderedAt={renderedAt} burnsHref={links.burns} />
          <AttentionSection />
          {/* before the CTA, so the CTA stays the page's close right above the footer: after it, the CTA's button sat
              in the top 56 px at the page's end on desktop, where the gold hand-off counts it as off screen and the
              sidebar's Join Swarm turned gold beside it (HUB-NOTES, Dec 15, 2026: Exchanges I use) */}
          <ExchangesSection />
          <SaleCta renderedAt={renderedAt} join={links.join} />
          <Footer links={links} method={method} />
        </main>
      </div>
      <HubClient renderedAt={renderedAt} />
    </>
  );
}

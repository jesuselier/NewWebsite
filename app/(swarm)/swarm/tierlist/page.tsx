import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { SWARM_ORIGIN } from "@/lib/swarm";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import GammaPageLife from "../gamma/_components/GammaPageLife";
import "../gamma/_components/gamma.css";
import { DISCLAIMER } from "../hub/_components/Footer";
import SaleCta from "../hub/_components/SaleCta";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import TierList from "./_components/TierList";
import TierListLife from "./_components/TierListLife";
import "./_components/tierlist.css";

// The Crypto tier list: joinswarm.ai/tierlist (a host rewrite in next.config.ts), /swarm/tierlist on Vercel preview
// deployments (Jesus, Dec 24, 2026: "make a tab on joinswarm.ai/tierlist w/ a better looking version of it"; design-lab/landing/HUB-NOTES.md "Dec 24, 2026: the tier list"). The tool's old
// address on Jesus's own site sends people here with their list (public/tier-list-moved.html). The page reads
// no data; a day, only so that the closing sale panel follows the calendar.
export const revalidate = 86400;

const TITLE = "Crypto Tier List Maker | Swarm";
const DESCRIPTION = "Make a crypto tier list. Pick your coins, rank them from S to F, then save the picture or share a link. Free, no sign-up.";
const KEYWORDS = "crypto tier list, crypto tier list maker, coin rankings, rank crypto coins, altcoin tier list";
// The page's share card, drawn in code (design-lab/landing/tierlist-og)
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-tierlist-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm crypto tier list: six tiers from S to F",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/tierlist" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/tierlist", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

function jsonLd(): string {
  const keep = structuredData["@graph"].filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person");
  const page = {
    "@type": ["WebPage", "WebApplication"],
    "@id": `${SWARM_ORIGIN}/tierlist#webpage`,
    url: `${SWARM_ORIGIN}/tierlist`,
    name: TITLE,
    description: DESCRIPTION,
    applicationCategory: "FinanceApplication",
    operatingSystem: "Any",
    offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    keywords: KEYWORDS,
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

// A list sent along from the tool's old address leaves the address bar before anything else on the page reads it (the
// analytics, the pixel); engine.js importMovedList picks it up.
const TAKE_MOVED = 'if(location.hash.indexOf("#moved=")===0){window.tlMoved=location.hash.slice(7);history.replaceState(null,"",location.pathname+location.search)}';

function now() {
  return Date.now();
}

export default function TierListPage() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return (
    <div className="gam tl">
      <GammaBarTop links={links} here="tierlist" />
      <main>
        <script dangerouslySetInnerHTML={{ __html: TAKE_MOVED }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
        <TierList />
        <SaleCta renderedAt={now()} join={links.join} />
        <footer className="ga-foot">
          <p>{DISCLAIMER} Coin logos and search from CoinGecko.</p>
          <a href={links.home}>Bittensor price</a>
        </footer>
      </main>
      <GammaPageLife />
      <TierListLife />
    </div>
  );
}

import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { getVenice } from "@/lib/hub/sources-venice";
import { veniceCharts } from "@/lib/hub/venice";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { DISCLAIMER } from "../hub/_components/Footer";
import SaleCta from "../hub/_components/SaleCta";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../subnets/_components/subnets.css";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import GammaPageLife from "../gamma/_components/GammaPageLife";
import SubnetVideos from "../subnets/_components/SubnetVideos";
import "../gamma/_components/gamma.css";
import HowVenice from "./_components/HowVenice";
import VeniceBoard from "./_components/VeniceBoard";
import "./_components/venice.css";

// The Venice page: joinswarm.ai/venice (a host rewrite in next.config.ts), /swarm/venice on Vercel preview deployments
// (Jesus, Dec 28, 2026: "we should have a venice AI tab ... breaking down its daily burns, revenue over the year ...
// similar art style to our burn for TAO"; design-lab/landing/HUB-NOTES.md "Dec 28, 2026: Venice page"). Free, as the
// burns and gamma pages are. ISR at 6 hours: every number is in the server's HTML with the time it was read, and the open
// page asks a public Base node for newer ones itself (useVenice.ts), so it costs our server nothing. Next lowers a page's
// revalidate to the shortest Data Cache entry its render reads, so the page reads only lib/hub/sources-venice.ts.
export const revalidate = 21600;
export const maxDuration = 60;

// his own explainer (Jesus, Dec 28, 2026: "at the bottom link my vvv explaine video")
const EXPLAINER = [{ id: "MkjnCMCiB68", title: "What Is VVV? Venice AI Token Explained for Beginners", secs: 967 }];
const TITLE = "Venice AI Burn Tracker: VVV Burned and Revenue | Swarm Data Hub";
const DESCRIPTION =
  "Free Venice AI tracker: how much VVV has been burned by day and by month, Venice's revenue, new VVV against burned, and the VVV price chart.";
const KEYWORDS = "Venice AI, VVV burn, VVV burn tracker, Venice AI revenue, VVV supply, VVV price, DIEM, Venice token";
// The page's share card, drawn in code (design-lab/landing/venice-og), with no numbers on it, since they would go stale
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-venice-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm Venice tracker: VVV burned by Venice AI, over red fire on dark water",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/venice" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  // Next merges metadata shallowly (generate-metadata.md, "Merging"): these two objects replace the layout's whole, so
  // its site name, locale, type, card and creator are repeated here
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/venice", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/** Site name, organisation and founder from the pitch's own structured data, plus this page. */
function jsonLd(readAt: number): string {
  const keep = structuredData["@graph"]
    .filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person")
    .map((n) => (n["@type"] === "WebSite" ? { ...n, alternateName: [...(n.alternateName ?? []), "Swarm Data Hub"] } : n));
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/venice#webpage`,
    url: `${SWARM_ORIGIN}/venice`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    about: [{ "@type": "Thing", name: "Venice AI", sameAs: "https://venice.ai/" }],
    keywords: KEYWORDS,
    dateModified: new Date(readAt).toISOString(),
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default async function VenicePage() {
  const renderedAt = now();
  const { view, candles } = await getVenice();
  const links = hubLinks(process.env.VERCEL_ENV);
  return (
    <div className="gam vn">
      <GammaBarTop links={links} here="venice" />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(view.head.ts) }} />
        <VeniceBoard view={view} charts={veniceCharts(candles)} renderedAt={renderedAt}>
          <SubnetVideos name="VVV" videos={EXPLAINER} />
          <HowVenice />
          <SaleCta renderedAt={renderedAt} join={links.join} signIn={links.portfolio} />
          <footer className="ga-foot">
            <p>{DISCLAIMER} Chain data from Base, prices from Hyperliquid. Not affiliated with Venice AI.</p>
            <a href={links.burns}>TAO burns</a>
          </footer>
        </VeniceBoard>
      </main>
      <GammaPageLife />
    </div>
  );
}

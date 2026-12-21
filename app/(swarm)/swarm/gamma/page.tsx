import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { gammaView } from "@/lib/hub/gamma";
import { hubLinks } from "@/lib/hub/links";
import { getGamma } from "@/lib/hub/sources-gamma";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { DISCLAIMER } from "../hub/_components/Footer";
import SaleCta from "../hub/_components/SaleCta";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import GammaBarTop from "./_components/GammaBarTop";
import GammaBoard from "./_components/GammaBoard";
import GammaPageLife from "./_components/GammaPageLife";
import HowGamma from "./_components/HowGamma";
import "./_components/gamma.css";

// The gamma page: joinswarm.ai/gamma (a host rewrite in next.config.ts), /swarm/gamma on Vercel preview deployments
// (Jesus, Dec 21, 2026: "maybe we can build a joinswarm.ai/gamma and track gamma purchases on bittensor?";
// design-lab/landing/HUB-NOTES.md "Dec 21, 2026: Gamma page"). ISR at an hour: every number is in the server's HTML,
// with the time it was read, and the open page asks swarm/api/gamma for newer ones (GammaBoard.tsx). Next lowers a page's revalidate to the shortest
// Data Cache entry its render reads, so the page reads only lib/hub/sources-gamma.ts (an hour or longer).
export const revalidate = 3600;
// Seconds: the head read's budget is 25 s (about 4 s normally), the day rows wait 15 s at most
export const maxDuration = 60;

const TITLE = "Bittensor Gamma Tracker: Gamma Bought | Swarm Data Hub";
const DESCRIPTION =
  "Free Bittensor gamma tracker: how much gamma has been bought and spent, by day and by subnet, and what gamma is, in plain words.";
const KEYWORDS = "Bittensor gamma, gamma tracker, subnet gamma, what is gamma on Bittensor, alpha burn, subnet services";
// The page's share card, drawn in code (design-lab/landing/gamma-og), with no numbers on it, since they would go stale
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-gamma-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm gamma tracker: gamma bought and spent on Bittensor, over a glowing blue hexagon core",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/gamma" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  // Next merges metadata shallowly (generate-metadata.md, "Merging"): these two objects replace the layout's whole, so
  // its site name, locale, type, card and creator are repeated here
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/gamma", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/** Site name, organisation and founder from the pitch's own structured data, plus this page. */
function jsonLd(readAt: number): string {
  const keep = structuredData["@graph"]
    .filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person")
    .map((n) => (n["@type"] === "WebSite" ? { ...n, alternateName: [...(n.alternateName ?? []), "Swarm Data Hub"] } : n));
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/gamma#webpage`,
    url: `${SWARM_ORIGIN}/gamma`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    about: [{ "@type": "Thing", name: "Bittensor", sameAs: "https://www.bittensor.com/" }],
    keywords: KEYWORDS,
    dateModified: new Date(readAt).toISOString(),
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default async function GammaPage() {
  const renderedAt = now();
  const { head, days, names } = await getGamma();
  const links = hubLinks(process.env.VERCEL_ENV);
  return (
    <div className="gam">
      <GammaBarTop links={links} />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(head.ts) }} />
        <GammaBoard init={gammaView(head, days, names)}>
          <HowGamma />
          <SaleCta renderedAt={renderedAt} join={links.join} />
          <footer className="ga-foot">
            <p>{DISCLAIMER} Chain data from Bittensor.</p>
            <a href={links.hub}>Back to the hub</a>
          </footer>
        </GammaBoard>
      </main>
      <GammaPageLife />
    </div>
  );
}

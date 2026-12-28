import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { SWARM_ORIGIN } from "@/lib/swarm";
import MembersPage from "../_member/MembersPage";

// joinswarm.ai/hub for everyone who is not a Swarm member (Jesus, Dec 28, 2026: "for the analytics and hub it's gated"):
// what is inside and how to get in. A member gets the hub itself at this address (proxy.ts, then HubPage.tsx through
// ../m/[pass]/hub). Nothing is read here, so none of the hub's numbers can be in this page.
export const revalidate = 86400;

// Search (Jesus, Dec 16, 2026: "Bittensor Analytics" or "Bittensor Subnet Analytics"): the phrase first, the brand last
// (HUB-NOTES, "Dec 16, 2026: SEO for Bittensor analytics"). One constant each, so the title tag, og, twitter and the
// JSON-LD WebPage always say the same thing; no cadence in either (tests/hub-seo.test.mjs)
const TITLE = "Bittensor Subnet Analytics and TAO Price | Swarm Data Hub";
const DESCRIPTION =
  "Bittensor analytics for Swarm members: subnet scores, heatmap, stake flow, subnet shorts, biggest wallets, supply and halving.";
// the JSON-LD WebPage's keywords (panel names and the two phrases only)
const KEYWORDS = "Bittensor analytics, Bittensor subnet analytics, TAO price, subnet screener, subnet heatmap, subnet shorts";
// The hub's own share card (Jesus, Dec 15, 2026: "Swarm Data Hub would be good"), rendered from
// design-lab/landing/hub-og/share-og.html by its render.mjs; /join keeps the pitch's card. A new file name, so X and
// other platforms that cache a card by its image URL fetch this one fresh.
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-hub-og-2-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm Data Hub: Bittensor trending subnets, crypto bubbles and heatmap, beside the glowing Swarm hexagon in a dark honeycomb",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/hub" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  // Next merges metadata shallowly (node_modules/next/dist/docs/01-app/03-api-reference/04-functions/generate-metadata.md,
  // "Merging"): these two objects replace the layout's whole, so its site name, locale, type, card and creator are
  // repeated here (they were missing from the hub's head until Dec 16, 2026)
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/hub", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/**
 * Site name, organisation and founder from the pitch's own structured data (one source), plus this page. The hub's copy
 * of the WebSite node adds "Swarm Data Hub" to its alternate names; the file itself, and so /join, stays as it is. The
 * page is about Bittensor (Dec 16, 2026), published by the organisation; dateModified is when this page was made.
 */
function jsonLd(renderedAt: number): string {
  const keep = structuredData["@graph"]
    .filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person")
    .map((n) => (n["@type"] === "WebSite" ? { ...n, alternateName: [...(n.alternateName ?? []), "Swarm Data Hub"] } : n));
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/hub#webpage`,
    url: `${SWARM_ORIGIN}/hub`,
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

export default function HubDoor() {
  const renderedAt = now();
  const links = hubLinks(process.env.VERCEL_ENV);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(renderedAt) }} />
      <MembersPage show="hub" title="Bittensor analytics" line="Every number we watch on Bittensor and its subnets, for Swarm members." here="hub" links={links} back={links.hub} renderedAt={renderedAt} />
    </>
  );
}

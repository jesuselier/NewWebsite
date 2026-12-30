import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { getSubnetOverview } from "@/lib/hub/sources-subnet-pages";
import { SWARM_ORIGIN } from "@/lib/swarm";
import SubnetList from "./_views/SubnetList";

// Every Bittensor subnet: joinswarm.ai/subnets (a host rewrite in next.config.ts), /swarm/subnets on previews (Jesus,
// Dec 26, 2026: "make unique", "use actual candlesticks";
// design-lab/landing/HUB-NOTES.md "Dec 26, 2026: Subnet pages"). ISR: ten minutes, the chain snapshot's own window.
export const revalidate = 600;
export const maxDuration = 60;

const TITLE = "Bittensor Subnets: Prices, Candlestick Charts and What Each One Does | Swarm";
const DESCRIPTION = "Every Bittensor subnet in one place: live prices, real candlestick charts and what each project does, in plain words. Free.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-subnets-share-1200x630.png?v=2", width: 1200, height: 630, type: "image/png", alt: "Bittensor subnets: prices, real charts and what each one does" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/subnets" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/subnets", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

function jsonLd(items: { name: string; slug: string }[]): string {
  const keep = structuredData["@graph"].filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person");
  const page = {
    "@type": "CollectionPage",
    "@id": `${SWARM_ORIGIN}/subnets#webpage`,
    url: `${SWARM_ORIGIN}/subnets`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    mainEntity: { "@type": "ItemList", numberOfItems: items.length, itemListElement: items.slice(0, 30).map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, url: `${SWARM_ORIGIN}/subnets/${x.slug}` })) },
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default async function SubnetsPage() {
  const renderedAt = now();
  const view = await getSubnetOverview();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(view.items) }} />
      <SubnetList view={view} links={hubLinks(process.env.VERCEL_ENV)} renderedAt={renderedAt} />
    </>
  );
}

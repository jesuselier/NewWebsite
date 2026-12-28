import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { getSubnetOverview } from "@/lib/hub/sources-subnet-pages";
import { SWARM_ORIGIN } from "@/lib/swarm";
import GammaBarTop from "../gamma/_components/GammaBarTop";
import { DISCLAIMER } from "../hub/_components/Footer";
import SaleCta from "../hub/_components/SaleCta";
import "../hub/hub.css";
import "../hub/viz-tokens.css";
import "../gamma/_components/gamma.css";
import CandleField from "./_components/CandleField";
import SubnetGrid from "./_components/SubnetGrid";
import SubnetLife from "./_components/SubnetLife";
import SubnetTabs from "./_components/SubnetTabs";
import "./_components/subnets.css";

// Every Bittensor subnet: joinswarm.ai/subnets (a host rewrite in next.config.ts), /swarm/subnets on previews (Jesus,
// Dec 26, 2026: "make unique", "use actual candlesticks";
// design-lab/landing/HUB-NOTES.md "Dec 26, 2026: Subnet pages"). ISR: 10 minutes, the chain snapshot's own window.
export const revalidate = 600;
export const maxDuration = 60;

const TITLE = "Bittensor Subnets: Prices, Candlestick Charts and What Each One Does | Swarm";
const DESCRIPTION = "Every Bittensor subnet in one place: live prices, real candlestick charts and what each project does, in plain words. Free.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-hub-og-2-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "Swarm data hub" };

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
  const links = hubLinks(process.env.VERCEL_ENV);
  const view = await getSubnetOverview();
  return (
    <div className="gam sn">
      <GammaBarTop links={links} here="subnets" />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(view.items) }} />
        <header className="sn-top">
          <h1>Bittensor subnets</h1>
          <p>Bittensor is a network of AI projects, and each project is a subnet with its own token. {view.items.length ? `Here are all ${view.items.length}.` : ""}</p>
          <SubnetTabs base={links.subnets} here="prices" />
        </header>
        {view.items.length ? (
          <>
            <CandleField items={view.items} base={links.subnets} hasUsd={view.hasUsd} taoUsd={view.taoUsd} />
            <div className="sn-in">
              <SubnetGrid items={view.items} base={links.subnets} hasUsd={view.hasUsd} taoUsd={view.taoUsd} />
              <details className="ga-how sn-index">
                <summary>All subnets by number</summary>
                <ul>
                  {[...view.items].sort((a, b) => a.n - b.n).map((x) => (
                    <li key={x.n}>
                      <a href={`${links.subnets}/${x.slug}`}><i>{x.n}</i> {x.name}</a>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </>
        ) : (
          <p className="sn-in sg-none">The Bittensor chain isn&rsquo;t answering right now. Please try again in a few minutes.</p>
        )}
        <div className="sn-in">
          <SaleCta renderedAt={renderedAt} join={links.join} />
          <footer className="ga-foot">
            <p>{DISCLAIMER} Prices from the Bittensor chain and Hyperliquid.</p>
            <a href={links.hub}>Back to the hub</a>
          </footer>
        </div>
      </main>
      <SubnetLife />
    </div>
  );
}

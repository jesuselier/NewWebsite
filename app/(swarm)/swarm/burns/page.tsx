import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import type { BurnsDays, BurnsHead, HeadFrom, PoolTaxBySubnet } from "@/lib/hub/burns";
import { hubLinks, type HubLinks } from "@/lib/hub/links";
import { getBurnsDays, getBurnsHead, getPoolTaxBySubnet } from "@/lib/hub/sources-burns";
import { SWARM_ORIGIN } from "@/lib/swarm";
import { DISCLAIMER } from "../hub/_components/Footer";
import SaleCta from "../hub/_components/SaleCta";
import "../hub/hub.css";
import "../hub/stat-tiles.css";
import "../hub/viz-tokens.css";
import BurnsBar from "./_components/BurnsBar";
import BurnsClient from "./_components/BurnsClient";
import HowBurns from "./_components/HowBurns";
import "./_components/fire.css";
import "./_components/burns.css";

// The burns page: joinswarm.ai/burns (a host rewrite in next.config.ts), /swarm/burns on Vercel preview deployments
// (Dec 17, 2026; design-lab/landing/HUB-NOTES.md "Dec 17, 2026: Burns page"). ISR at a day: the HTML carries every
// number as of the head entry's block, with its block and UTC time shown, for readers without JavaScript, crawlers and
// share previews; the browser makes every number live from the chain itself (lib/hub/burnsLive.ts), at no server cost.
// Next lowers a page's revalidate to the shortest Data Cache entry its render reads, so the page reads only
// lib/hub/sources-burns.ts (entries at 86400 or kept for good; tests/hub-cadence.test.mjs).
// The page (Build C): the bar, then BurnsClient (the fire hero and the panels, one store moved by the chain), then the
// closing How, the CTA and the footer, which are server HTML only. The server's data crosses to the browser once, as
// BurnsClient's `init`; every panel derives its numbers from it through lib/hub/burns.ts, on both sides.
export const revalidate = 86400;
// Seconds: the head read has a 30 s budget (about 3 s normally, plus the runtime's metadata on a cold instance for
// the subnet names), the day rows and the hub's day blocks DAY_WAIT_MS (15 s) each at most, the rest in after().
export const maxDuration = 60;

// No cadence word in either (tests/hub-seo.test.mjs CADENCE bans "live" and "daily"), no dash. The description (Dec 18,
// 2026) uses the words people search for: how much TAO has been burned, the burn rate, the pool liquidity tax (the
// chain's own name for it); no rate in it, so it never goes stale when root changes the tax
const TITLE = "Bittensor Burn Tracker: TAO Burned | Swarm Data Hub";
const DESCRIPTION =
  "Free Bittensor burn tracker: how much TAO has been burned since the v508 upgrade, the burn rate, the pool liquidity tax by subnet and alpha burned.";
const KEYWORDS = "Bittensor burn tracker, TAO burned, Bittensor burn, pool liquidity tax, alpha burn, subnet burns";
// The page's share card, drawn in code (design-lab/landing/burns-og: the fire shader at a fixed time, the Swarm logo and
// the wordmark in HTML fonts), with no numbers on it, since they would go stale
const OG_IMAGE = {
  url: "/brand/swarm/social/swarm-burns-og-1200x630.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: "Swarm Bittensor burn tracker: a hexagon of embers above a field of fire",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/burns" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  // Next merges metadata shallowly (generate-metadata.md, "Merging"): these two objects replace the layout's whole, so
  // its site name, locale, type, card and creator are repeated here
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/burns", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

/** Site name, organisation and founder from the pitch's own structured data, plus this page. */
function jsonLd(renderedAt: number): string {
  const keep = structuredData["@graph"]
    .filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person")
    .map((n) => (n["@type"] === "WebSite" ? { ...n, alternateName: [...(n.alternateName ?? []), "Swarm Data Hub"] } : n));
  const page = {
    "@type": "WebPage",
    "@id": `${SWARM_ORIGIN}/burns#webpage`,
    url: `${SWARM_ORIGIN}/burns`,
    name: TITLE,
    description: DESCRIPTION,
    inLanguage: "en",
    isPartOf: { "@id": `${SWARM_ORIGIN}/#website` },
    publisher: { "@id": `${SWARM_ORIGIN}/#organization` },
    // Bittensor's identity for search engines: its official site, named here only (never read, never a link)
    about: [{ "@type": "Thing", name: "Bittensor", sameAs: "https://www.bittensor.com/" }],
    mentions: [{ "@type": "Thing", name: "TAO" }],
    keywords: KEYWORDS,
    dateModified: new Date(renderedAt).toISOString(),
  };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

/**
 * Everything the page's components get from the server (Build C's props): the head entry and where it came from, the
 * UTC day rows with the newest alpha rows, the pool tax by subnet (null before the tax), the render time and links.
 * Every figure the page shows derives from these through lib/hub/burns.ts, on the server and in the browser alike.
 */
export type BurnsPageData = {
  head: BurnsHead;
  from: HeadFrom;
  days: BurnsDays;
  poolTax: PoolTaxBySubnet | null;
  renderedAt: number;
  links: HubLinks;
};

function now() {
  return Date.now();
}

/** The data, read in parallel where it can be: the head first (the other two count to its block and date). */
async function loadBurnsPage(): Promise<BurnsPageData> {
  const renderedAt = now();
  const { head, from } = await getBurnsHead();
  const [days, poolTax] = await Promise.all([getBurnsDays(head.ts), getPoolTaxBySubnet(head)]);
  return { head, from, days, poolTax, renderedAt, links: hubLinks(process.env.VERCEL_ENV) };
}

export default async function BurnsPage() {
  const data = await loadBurnsPage();
  const { head, from, days, poolTax, links } = data;
  return (
    <div className="burns" data-from={from}>
      <BurnsBar links={links} />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(data.renderedAt) }} />
        <BurnsClient init={{ head, from, days, poolTax }} />
        <div className="bs-wrap bs-end">
          <HowBurns />
          <SaleCta renderedAt={data.renderedAt} join={links.join} />
          <footer className="bs-foot">
            <p>
              {DISCLAIMER} Chain data from Bittensor. TAO price from Hyperliquid.
            </p>
            <a href={links.home}>Bittensor price</a>
          </footer>
        </div>
      </main>
    </div>
  );
}

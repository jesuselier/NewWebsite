import type { Metadata } from "next";
import structuredData from "@/design-lab/landing/swarm-site/structured-data.json";
import { hubLinks } from "@/lib/hub/links";
import { SWARM_ORIGIN } from "@/lib/swarm";
import MembersPage from "../../_member/MembersPage";

// joinswarm.ai/subnets/scores for everyone who is not a Swarm member (Dec 28, 2026): what the scores are and how to get
// in. Members get _views/Scores.tsx at this address (proxy.ts). Nothing is read here, so nothing of theirs can be in it.
export const revalidate = 86400;

const TITLE = "Bittensor Subnet Scores: Trade or Hold? Revenue, Inflation and Risk | Swarm";
const DESCRIPTION = "Every Bittensor subnet scored out of 100 on revenue, 90-day price, inflation, locked team tokens, big wallets, token inflows and removal risk, side by side. For Swarm members.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-scores-share-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "Trade or hold? Every Bittensor subnet scored out of 100" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/subnets/scores" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/subnets/scores", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

function jsonLd(): string {
  const keep = structuredData["@graph"].filter((n) => n["@type"] === "WebSite" || n["@type"] === "Organization" || n["@type"] === "Person");
  const url = `${SWARM_ORIGIN}/subnets/scores`;
  const page = { "@type": "WebPage", "@id": `${url}#webpage`, url, name: TITLE, description: DESCRIPTION, inLanguage: "en", isPartOf: { "@id": `${SWARM_ORIGIN}/#website` }, publisher: { "@id": `${SWARM_ORIGIN}/#organization` } };
  return JSON.stringify({ "@context": "https://schema.org", "@graph": [...keep, page] }).replaceAll("<", "\\u003c");
}

function now() {
  return Date.now();
}

export default function ScoresPage() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd() }} />
      <MembersPage show="scores" title="Trade or hold?" line="Every Bittensor subnet, scored out of 100 on what matters if you hold its token for years." here="subnets" links={links} back={`${links.subnets}/scores`} renderedAt={now()} />
    </>
  );
}

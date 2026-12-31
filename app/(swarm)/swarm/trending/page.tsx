import type { Metadata } from "next";
import { hubLinks } from "@/lib/hub/links";
import MembersPage from "../_member/MembersPage";

// joinswarm.ai/trending for everyone who is not a Swarm member (Dec 28, 2026). A member gets Trending itself at this address
// (proxy.ts, then _views/Trending.tsx through ../m/[pass]/trending). None of its numbers can be in this page.
export const revalidate = 86400;

const TITLE = "Trending Bittensor Subnets and New Subnets | Swarm";
const DESCRIPTION = "See which Bittensor subnets moved over 5% in an hour, up or down, and every new subnet as it registers, with its price, market cap and candles.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-trending-share-1200x630.png?v=3", width: 1200, height: 630, type: "image/png", alt: "Trending Bittensor subnets, and the new ones" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/trending" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/trending", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};


export default function TrendingDoor() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return <MembersPage title="Trending" here="trending" links={links} back={links.trending} />;
}

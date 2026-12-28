import type { Metadata } from "next";
import { hubLinks } from "@/lib/hub/links";
import MembersPage from "../_member/MembersPage";

// joinswarm.ai/whales for everyone who is not a Swarm member (Dec 28, 2026): what whale watch holds and how to get in. A
// member gets whale watch itself at this address (proxy.ts, then _views/Whales.tsx through ../m/[pass]/whales). Nothing is
// read here, so none of its numbers can be in this page.
export const revalidate = 86400;

const TITLE = "Bittensor Whale Watch: Biggest TAO Wallets and Moves | Swarm";
const DESCRIPTION = "Track the 100 biggest Bittensor wallets: who is adding, who is selling, which wallets belong to a subnet's team, and every move over $100,000.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-whales-share-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "Whale watch: the biggest Bittensor wallets and every move over $100,000" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/whales" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/whales", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

const now = () => Date.now();

export default function WhalesDoor() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return <MembersPage show="whales" title="Whale watch" line="The 100 biggest Bittensor wallets, and what they are doing." here="whales" links={links} back={links.whales} renderedAt={now()} />;
}

import type { Metadata } from "next";
import { hubLinks } from "@/lib/hub/links";
import MembersPage from "../_member/MembersPage";

// joinswarm.ai/portfolio for everyone who is not a Swarm member (Dec 28, 2026). A member gets the Portfolio itself at this address
// (proxy.ts, then _views/PortfolioView.tsx through ../m/[pass]/portfolio).
export const revalidate = 86400;

const TITLE = "Bittensor Portfolio Tracker for TAO and Subnets | Swarm";
const DESCRIPTION = "Track a Bittensor wallet: what TAO and your subnets are worth, what they made or lost, and alerts when something big happens to what you hold.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-portfolio-share-1200x630.png?v=3", width: 1200, height: 630, type: "image/png", alt: "A Bittensor portfolio, with alerts on what you hold" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/portfolio" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/portfolio", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

export default function PortfolioDoor() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return <MembersPage title="Portfolio" here="portfolio" links={links} back={links.portfolio} />;
}

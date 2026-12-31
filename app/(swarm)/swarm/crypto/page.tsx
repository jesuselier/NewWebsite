import type { Metadata } from "next";
import { hubLinks } from "@/lib/hub/links";
import MembersPage from "../_member/MembersPage";

// joinswarm.ai/crypto for everyone who is not a Swarm member (Dec 29, 2026). A member gets the page itself at this address
// (proxy.ts, then _views/Crypto.tsx through ../m/[pass]/crypto). None of its numbers can be in this page.
export const revalidate = 86400;

const TITLE = "Crypto Momentum, Risk On or Risk Off, Trade or Hold | Swarm";
const DESCRIPTION = "See if the crypto market is risk on or risk off, the momentum of Bitcoin, Ethereum, Solana and the other main coins, and which ones score as a hold or a trade.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-crypto-share-1200x630.png?v=3", width: 1200, height: 630, type: "image/png", alt: "Risk on or risk off, and the momentum of the main coins" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/crypto" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/crypto", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

export default function CryptoDoor() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return <MembersPage title="Crypto" here="crypto" links={links} back={links.crypto} />;
}

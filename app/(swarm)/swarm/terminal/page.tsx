import type { Metadata } from "next";
import { hubLinks } from "@/lib/hub/links";
import MembersPage from "../_member/MembersPage";

// joinswarm.ai/terminal for everyone who is not a Swarm member (Dec 28, 2026): what the terminal holds and how to get in.
// A member gets the terminal itself at this address (proxy.ts, then _views/TerminalView.tsx through ../m/[pass]/terminal).
// Nothing is read here, so none of its numbers can be in this page.
export const revalidate = 86400;

const TITLE = "Bittensor Trading Terminal: Build Your Own Screen | Swarm";
const DESCRIPTION = "Put the Bittensor charts, subnets and numbers you follow on one screen: candlesticks, a watchlist, trades, whale moves and what your wallet is worth.";
const OG_IMAGE = { url: "/brand/swarm/social/swarm-terminal-share-1200x630.png", width: 1200, height: 630, type: "image/png", alt: "Bittensor terminal: build your own trading screen" };

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/terminal" },
  robots: { index: true, follow: true, "max-image-preview": "large" },
  openGraph: { siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "/terminal", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
};

const now = () => Date.now();

export default function TerminalDoor() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return <MembersPage show="terminal" title="Terminal" line="Every subnet and number you follow, on one screen you arrange." here="terminal" links={links} back={links.terminal} renderedAt={now()} />;
}

import type { Metadata } from "next";
import { hubLinks } from "@/lib/hub/links";
import MembersPage from "../_member/MembersPage";

// joinswarm.ai/affiliate for everyone who is not a Swarm member (Dec 30, 2026). A member gets the page itself at this
// address (proxy.ts, then _views/Affiliate.tsx through ../m/[pass]/affiliate). Not for search engines: it is a sign-in.
export const revalidate = 86400;

export const metadata: Metadata = { title: "Affiliate | Swarm", description: "Swarm members share their own link and earn from everyone who joins with it.", alternates: { canonical: "/affiliate" }, robots: { index: false, follow: true } };

export default function AffiliateDoor() {
  const links = hubLinks(process.env.VERCEL_ENV);
  return <MembersPage title="Affiliate" here="affiliate" links={links} back={links.affiliate} />;
}

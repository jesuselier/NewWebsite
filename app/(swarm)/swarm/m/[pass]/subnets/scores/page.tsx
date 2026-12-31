import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hubLinks } from "@/lib/hub/links";
import { pagesPass } from "@/lib/member/session";
import SubnetsView from "../../../../subnets/_views/SubnetsView";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 28, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist.
// The numbers are asked for by the page (lib/hub/sources-desk.ts).
export const revalidate = 86400;

export const metadata: Metadata = { title: "Bittensor Subnet Scores | Swarm", robots: { index: false, follow: false } };

export function generateStaticParams(): { pass: string }[] {
  return [];
}

export default async function MemberScores({ params }: { params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  return <SubnetsView links={hubLinks(process.env.VERCEL_ENV)} first="score" />;
}

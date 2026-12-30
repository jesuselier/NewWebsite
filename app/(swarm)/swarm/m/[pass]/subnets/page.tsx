import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { forNow, quickly } from "@/lib/hub/cached";
import { hubLinks } from "@/lib/hub/links";
import { getMemberOverview } from "@/lib/hub/sources-subnet-pages";
import { pagesPass } from "@/lib/member/session";
import SubnetList from "../../../subnets/_views/SubnetList";
import "../../../whales/_components/whales.css";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 28, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist.
export const revalidate = 1800;
export const maxDuration = 60;

export const metadata: Metadata = { title: "Bittensor Subnets | Swarm", robots: { index: false, follow: false } };

export function generateStaticParams(): { pass: string }[] {
  return [];
}

function now() {
  return Date.now();
}

export default async function MemberSubnets({ params }: { params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  quickly("subnets");
  const view = await getMemberOverview();
  return <SubnetList view={view} links={hubLinks(process.env.VERCEL_ENV)} renderedAt={now()} member soon={await forNow()} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hubLinks } from "@/lib/hub/links";
import { pagesPass } from "@/lib/member/session";
import Affiliate from "../../../affiliate/_views/Affiliate";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 30, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist. One page for every member: their own link comes after it
// (api/member/link).
export const revalidate = 86400;

export const metadata: Metadata = { title: "Affiliate | Swarm", robots: { index: false, follow: false } };

export function generateStaticParams(): { pass: string }[] {
  return [];
}

export default async function MemberAffiliate({ params }: { params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  return <Affiliate links={hubLinks(process.env.VERCEL_ENV)} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pagesPass } from "@/lib/member/session";
import HubPage from "../../../../hub/HubPage";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 28, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist.
// Made at build and kept ten minutes (HubPage.tsx has why), so a member never waits for the chain.
export const revalidate = 600;
export const maxDuration = 60;

export const metadata: Metadata = { title: "Bittensor Analytics | Swarm", robots: { index: false, follow: false } };

export function generateStaticParams(): { pass: string }[] {
  const pass = pagesPass(process.env);
  return pass ? [{ pass }] : [];
}

export default async function MemberHub({ params }: { params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  return <HubPage />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hubLinks } from "@/lib/hub/links";
import { pagesPass } from "@/lib/member/session";
import Crypto from "../../../crypto/_views/Crypto";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 29, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist.
// The numbers are asked for by the page (lib/hub/sources-desk.ts).
export const revalidate = 86400;

export const metadata: Metadata = { title: "Crypto | Swarm", robots: { index: false, follow: false } };

export function generateStaticParams(): { pass: string }[] {
  return [];
}

export default async function MemberCrypto({ params }: { params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  return <Crypto links={hubLinks(process.env.VERCEL_ENV)} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { forNow, quickly } from "@/lib/hub/cached";
import { hubLinks } from "@/lib/hub/links";
import { getScoreboard } from "@/lib/hub/sources-subnet-pages";
import { pagesPass } from "@/lib/member/session";
import Scores from "../../../../subnets/_views/Scores";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 28, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist.
export const revalidate = 1800;
export const maxDuration = 60;

export const metadata: Metadata = { title: "Bittensor Subnet Scores | Swarm", robots: { index: false, follow: false } };

export function generateStaticParams(): { pass: string }[] {
  return [];
}

function now() {
  return Date.now();
}

export default async function MemberScores({ params }: { params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  quickly("scores");
  const { rows, through, taoUsd } = await getScoreboard();
  // the scores need the chain and TAO's price: without them the last good copy of the page stays up
  if (!rows.length) throw new Error("scores: the chain did not answer");
  return <Scores rows={rows} through={through} taoUsd={taoUsd} links={hubLinks(process.env.VERCEL_ENV)} at={now()} soon={await forNow()} />;
}

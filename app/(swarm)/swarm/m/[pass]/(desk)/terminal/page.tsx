import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pagesPass } from "@/lib/member/session";
import DeskFirst from "../../../../_member/DeskFirst";

// Reached only through proxy.ts, for a signed-in Swarm member (Dec 28, 2026). `pass` is the part of the address nobody
// outside knows; any other one is a page that does not exist. The same for every member: which tiles stand where is in
// their own browser (lib/hub/terminal.ts), and the numbers are asked for by the page (lib/hub/sources-desk.ts). The tiles
// themselves are in the layout over it (terminal/_views/DeskView.tsx), so they stay while Analytics is looked at.
export const revalidate = 86400;

export const metadata: Metadata = { title: "Terminal | Swarm", robots: { index: false, follow: false } };

export function generateStaticParams(): { pass: string }[] {
  return [];
}

export default async function MemberTerminal({ params }: { params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  return <DeskFirst page="terminal" next />;
}

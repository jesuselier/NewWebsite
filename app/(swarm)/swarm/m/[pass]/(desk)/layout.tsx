import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { hubLinks } from "@/lib/hub/links";
import { pagesPass } from "@/lib/member/session";
import DeskView from "../../../terminal/_views/DeskView";

// The Terminal's two sides, Trade (terminal/page.tsx) and Analytics (hub/page.tsx), under one bar (Jesus, Dec 30, 2026: "hub
// I'm sure we can keep it in the same page as main terminal hub"). Going from one to the other keeps this layout, so the
// tiles stay as they were. Reached only through proxy.ts, for a signed-in Swarm member.
export default async function DeskLayout({ children, params }: { children: ReactNode; params: Promise<{ pass: string }> }) {
  if ((await params).pass !== pagesPass(process.env)) notFound();
  return <DeskView links={hubLinks(process.env.VERCEL_ENV)}>{children}</DeskView>;
}

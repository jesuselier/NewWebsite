import type { NextRequest } from "next/server";
import { inHurry } from "@/lib/hub/cached";
import { getTopTen } from "@/lib/hub/sources-subnet-pages";
import { isMember } from "@/lib/member/request";

// A subnet's ten biggest wallets (Dec 28, 2026), for whale watch's window and the terminal: asked by a member's browser
// when a subnet is opened there. For Swarm members only, like the pages that ask. The numbers are the subnet page's own
// (an hour, sources-subnet-facts.ts). GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ n: string }> }): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { n } = await params;
  if (!/^[1-9][0-9]{0,3}$/.test(n)) return Response.json({ error: "no such subnet" }, { status: 404, headers: HEAD });
  const top = await inHurry(() => getTopTen(Number(n))).then((r) => r.got, (e: unknown) => {
    console.warn(`[hub] top ten of ${n}: ${(e as Error)?.message}`);
    return null;
  });
  return top ? Response.json(top, { headers: HEAD }) : Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
}

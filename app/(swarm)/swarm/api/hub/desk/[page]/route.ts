import type { NextRequest } from "next/server";
import { deskText } from "@/lib/hub/sources-desk";
import { isMember } from "@/lib/member/request";

// The numbers of the terminal, whale watch, Trending, Crypto, Subnets and the money flow (Dec 28, 2026), asked by a member's browser when the page opens and again
// while it stays open (_member/useDesk.ts). For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ page: string }> }): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { page } = await params;
  if (page !== "terminal" && page !== "whales" && page !== "trending" && page !== "crypto" && page !== "subnets" && page !== "flow") return Response.json({ error: "no such page" }, { status: 404, headers: HEAD });
  const got = await deskText(page);
  if (got === null) return Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
  return new Response(got.body, { headers: { ...HEAD, "Content-Type": "application/json; charset=utf-8", "X-Made": String(got.at) } });
}

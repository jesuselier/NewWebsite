import type { NextRequest } from "next/server";
import { getCoinChart } from "@/lib/hub/sources-coins";
import { isMember } from "@/lib/member/request";

// One main coin's candles (Dec 29, 2026), for the window on the Crypto page: asked by a member's browser when a coin is
// opened there. For Swarm members only, like the page that asks. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ s: string }> }): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { s } = await params;
  try {
    const chart = /^[A-Z]{2,8}$/.test(s) ? await getCoinChart(s) : null;
    return chart ? Response.json(chart, { headers: HEAD }) : Response.json({ error: "no such coin" }, { status: 404, headers: HEAD });
  } catch (e) {
    console.warn(`[hub] coin ${s}: ${(e as Error)?.message}`);
    return Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
  }
}

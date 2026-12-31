import type { NextRequest } from "next/server";
import { whaleLot } from "@/lib/hub/sources-deeds";
import { isMember } from "@/lib/member/request";

// What the big wallets on whale watch did this month (Dec 31, 2026; lib/hub/sources-deeds.ts), a sixteenth of them at a
// time: which of those somebody looks at does not come here. For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ lot: string }> }): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { lot } = await params;
  if (!/^[0-9a-f]$/.test(lot)) return Response.json({ error: "no such lot" }, { status: 404, headers: HEAD });
  try {
    return Response.json(await whaleLot(lot), { headers: { ...HEAD, "Cache-Control": "private, max-age=120" } });
  } catch (e) {
    console.warn(`[hub] deeds: ${(e as Error)?.message}`);
    return Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
  }
}

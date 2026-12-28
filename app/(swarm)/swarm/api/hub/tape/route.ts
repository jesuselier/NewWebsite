import type { NextRequest } from "next/server";
import { tapeStart } from "@/lib/hub/sources-tape";
import { isMember } from "@/lib/member/request";

// The live tape's start (Dec 28, 2026): the last blocks' subnet purchases and sales, asked for once when a member opens
// whale watch or the terminal, and after the tab was away (lib/hub/sources-tape.ts). For Swarm members only. GET only,
// not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  try {
    return Response.json(await tapeStart(), { headers: HEAD });
  } catch (e) {
    console.warn(`[hub] tape: ${(e as Error)?.message}`);
    return Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
  }
}

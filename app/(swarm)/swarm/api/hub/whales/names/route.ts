import type { NextRequest } from "next/server";
import { getWalletNames } from "@/lib/hub/sources-subnet-pages";
import { isMember } from "@/lib/member/request";

// Every wallet somebody has put a name to (Dec 28, 2026): the teams', the exchanges', the known ones. Asked whole by a
// member's browser when it opens a wallet that is not in whale watch's list (whales/_components/useLook.ts), so the wallet
// itself is never sent here. For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const names = await getWalletNames().catch((e: unknown) => {
    console.warn(`[hub] wallet names: ${(e as Error)?.message}`);
    return null;
  });
  return names ? Response.json(names, { headers: HEAD }) : Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
}

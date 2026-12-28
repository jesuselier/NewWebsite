import { after, type NextRequest } from "next/server";
import { shortersResponse, type ShortersResult } from "@/lib/hub/shorters";
import { getShortersAnswer } from "@/lib/hub/sources-shorters";
import { isMember } from "@/lib/member/request";

// Shorter wallets (Dec 16, 2026): the breakdown the Subnet shorts panel's 10 largest shorters open (holdings now, the
// change over 30 days). No parameters: it answers for the current largest shorters only, so it is not a lookup of any
// wallet (the query string is ignored). GET only. Served at /swarm/api/hub/... because next.config.ts sends every other
// new joinswarm.ai path to the 404 page. The reads are lib/hub/sources-shorters.ts's, on the server only; the answer
// waits about 9 s at most for the 30D part, then answers with what it has (complete: false, cached briefly) and keeps
// reading after the answer, so the next request finds the rest cached. Not for search engines (X-Robots-Tag). Anything
// that throws past the read's own fallbacks answers the 503 with the same headers (review, Dec 16, 2026), never Next's
// bare 500. For Swarm members only since Dec 28, 2026, as the panel that asks for it is (lib/member/request.ts).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  let r: ShortersResult;
  try {
    r = await getShortersAnswer();
  } catch (error) {
    console.warn(`[hub] shorters: the route's read failed: ${(error as Error)?.message}`);
    r = { kind: "down" };
  }
  if (r.kind === "ok") after(() => r.rest);
  const out = shortersResponse(r);
  return new Response(out.body, { status: out.status, headers: out.headers });
}

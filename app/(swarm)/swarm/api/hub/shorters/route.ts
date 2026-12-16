import { after } from "next/server";
import { shortersResponse } from "@/lib/hub/shorters";
import { getShortersAnswer } from "@/lib/hub/sources-shorters";

// Shorter wallets (Dec 16, 2026): the breakdown the Subnet shorts panel's 10 largest shorters open (holdings now, the
// change over 30 days). No parameters: it answers for the current largest shorters only, so it is not a lookup of any
// wallet (the query string is ignored). GET only. Served at /swarm/api/hub/... because next.config.ts sends every other
// new joinswarm.ai path to the 404 page. The reads are lib/hub/sources-shorters.ts's, on the server only; the answer
// waits about 9 s at most for the 30D part, then answers with what it has (complete: false, cached briefly) and keeps
// reading after the answer, so the next request finds the rest cached. Not for search engines (X-Robots-Tag).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(): Promise<Response> {
  const r = await getShortersAnswer();
  if (r.kind === "ok") after(() => r.rest);
  const out = shortersResponse(r);
  return new Response(out.body, { status: out.status, headers: out.headers });
}

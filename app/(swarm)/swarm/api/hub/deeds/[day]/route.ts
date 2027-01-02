import type { NextRequest } from "next/server";
import { dayDeeds, daysList, notedSince, packedFor } from "@/lib/hub/sources-deeds";
import { isMember } from "@/lib/member/request";

// A day's notes on which wallets did something in which block (Dec 31, 2026; lib/hub/deeds.ts), the same file for everybody:
// the member's browser looks for its own wallet in it by itself, and no address comes here. "w42" is the list of who did
// something on which of 32 days, the same for everybody too. With a "z" in front it comes packed (gzip), for the browser to
// open itself. For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ day: string }> }): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { day } = await params;
  const [, z, list, one] = /^(z?)(?:w([1-9][0-9]{0,2})|([1-9][0-9]{2,4}))$/.exec(day) ?? [];
  if (!list && !one) return Response.json({ error: "no such day" }, { status: 404, headers: HEAD });
  try {
    const got = await (list ? daysList(Number(list)) : dayDeeds(Number(one)));
    // how far back there are any, so that nobody asks for days that aren't noted yet
    const since = notedSince();
    const head = since === null ? HEAD : { ...HEAD, "X-Since": String(since) };
    if (!got) return Response.json({ error: "not read" }, { status: 404, headers: head });
    // a day that is whole never changes, nor do 32 of them
    return new Response(new Uint8Array(z ? await packedFor(got.body, !!list) : got.body), { headers: { ...head, "Content-Type": "application/octet-stream", "Cache-Control": got.whole ? "private, max-age=2592000, immutable" : "private, max-age=60" } });
  } catch (e) {
    console.warn(`[hub] deeds: ${(e as Error)?.message}`);
    return Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
  }
}

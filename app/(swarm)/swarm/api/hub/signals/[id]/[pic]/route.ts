import type { NextRequest } from "next/server";
import { getPicture } from "@/lib/hub/sources-signals";
import { isMember } from "@/lib/member/request";

// A picture posted with a signal (Dec 30, 2026): Discord's own link to it is signed and ends after a day, and would tell
// Discord who is looking. For Swarm members only; kept by their own browser.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; pic: string }> }): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { id, pic } = await params;
  const got = await getPicture(id, pic);
  if (!got) return Response.json({ error: "no such picture" }, { status: 404, headers: HEAD });
  return new Response(got.body, { headers: { ...HEAD, "Cache-Control": "private, max-age=604800, immutable", "Content-Type": got.type, "Content-Security-Policy": "default-src 'none'", "X-Content-Type-Options": "nosniff" } });
}

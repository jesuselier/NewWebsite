import type { NextRequest } from "next/server";
import { keepTime } from "@/lib/hub/clock";
import { answerOnce } from "@/lib/hub/sameAnswer";
import { getNetNews } from "@/lib/hub/sources-news";
import { isMember } from "@/lib/member/request";

// One subnet's own posts on X, for its page (Dec 30, 2026): what is kept for the Terminal anyway, so it asks X for nothing.
// For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ n: string }> }): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { n } = await params;
  if (!/^[1-9][0-9]{0,3}$/.test(n)) return Response.json({ error: "no such subnet" }, { status: 404, headers: HEAD });
  keepTime();
  const news = await getNetNews(Number(n));
  // the page keeps the posts it has
  if (!news) return Response.json({ error: "not now" }, { status: 503, headers: HEAD });
  return answerOnce(request, news, HEAD);
}

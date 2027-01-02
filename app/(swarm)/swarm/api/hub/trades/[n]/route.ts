import { after, type NextRequest } from "next/server";
import { bookOf, growBook } from "@/lib/hub/sources-trades";
import { isMember } from "@/lib/member/request";

// One subnet's trades of the past day (Dec 29, 2026), asked for when the Terminal shows them (lib/hub/sources-trades.ts);
// what comes after, the member's browser hears from the chain itself. For Swarm members only. GET only, not for search
// engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ n: string }> }): Promise<Response> {
  const began = Date.now();
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const { n } = await params;
  if (!/^[1-9][0-9]{0,3}$/.test(n)) return Response.json({ error: "no such subnet" }, { status: 404, headers: HEAD });
  try {
    // "?known": what is there, at once; the page asks for the newest blocks next
    const known = request.nextUrl.searchParams.has("known");
    const book = await bookOf(Number(n), known);
    if (book.more && !known) after(() => growBook(began + 50_000));
    return Response.json(book, { headers: HEAD });
  } catch (e) {
    console.warn(`[hub] trades: ${(e as Error)?.message}`);
    return Response.json({ error: "no answer" }, { status: 503, headers: HEAD });
  }
}

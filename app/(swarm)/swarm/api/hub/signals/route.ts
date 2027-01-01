import type { NextRequest } from "next/server";
import { answerOnce } from "@/lib/hub/sameAnswer";
import { getSignals } from "@/lib/hub/sources-signals";
import { isMember } from "@/lib/member/request";

// The Terminal's Signals tile (Dec 30, 2026): what is posted in the Swarm Discord's signals channels
// (lib/hub/sources-signals.ts). For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<Response> {
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const signals = await getSignals();
  // the page keeps the signals it has
  if (!signals) return Response.json({ error: "not now" }, { status: 503, headers: HEAD });
  return answerOnce(request, signals, HEAD);
}

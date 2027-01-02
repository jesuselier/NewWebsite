import type { NextRequest } from "next/server";
import { whopName } from "@/lib/hub/affiliate";
import { percentOf } from "@/lib/member/rates";
import { memberId } from "@/lib/member/request";
import { whopSettings } from "@/lib/member/session";
import { usernameOf } from "@/lib/member/whop";

// The signed-in member's own Whop username, for their affiliate link (Dec 30, 2026; affiliate/_components/MyLink.tsx), and
// the percentage they get of what it brings.
// Asked of Whop when they open the page and kept nowhere. Null when Whop does not say: the page then lets them type it.
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<Response> {
  const user = memberId(request);
  if (user === null) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const set = whopSettings(process.env);
  const name = set && user !== "preview" ? whopName(await usernameOf(user, set.apiKey)) : null;
  return Response.json({ name, percent: percentOf(name) }, { headers: HEAD });
}

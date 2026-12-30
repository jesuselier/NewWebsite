import type { NextRequest } from "next/server";
import { memberId } from "@/lib/member/request";
import { whopSettings } from "@/lib/member/session";
import { discordLinked } from "@/lib/member/whop";

// Is a Discord account connected to the signed-in member's Whop (Dec 30, 2026)? Without one Whop gives them no Swarm role,
// and they never see the channels. For the member alone, asked by their own browser (_member/Discord.tsx), which keeps the
// yes or no; this site keeps nothing of it. `linked` null: Whop does not say.
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<Response> {
  const user = memberId(request);
  if (!user) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const set = whopSettings(process.env);
  return Response.json({ linked: set && user !== "preview" ? await discordLinked(user, set.apiKey) : null }, { headers: HEAD });
}

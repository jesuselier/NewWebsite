import type { NextRequest } from "next/server";
import { BODY_MOST, hear } from "@/lib/hub/sources-talk";

// Where Ditto calls when a subnet's owner wrote something on Bittensor's Discord (Dec 30, 2026; lib/hub/sources-talk.ts).
// Only what is signed with the secret it gave the live site is taken, and it is told nothing but whether it was.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const HEAD = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const say = (status: number) => Response.json({ ok: status === 200 }, { status, headers: HEAD });

export async function POST(request: NextRequest): Promise<Response> {
  if (!request.headers.has("X-Ditto-Signature-256")) return say(401);
  if (!(Number(request.headers.get("content-length") ?? 0) <= BODY_MOST)) return say(413);
  try {
    const raw = await request.text();
    if (raw.length > BODY_MOST) return say(413);
    return say((await hear(request.headers, raw)) === "taken" ? 200 : 401);
  } catch (e) {
    console.warn(`[hub] talk: ${(e as Error)?.message}`);
    return say(503);
  }
}

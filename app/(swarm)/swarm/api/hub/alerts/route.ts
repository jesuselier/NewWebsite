import type { NextRequest } from "next/server";
import { wantsIn } from "@/lib/hub/alerts";
import { dropDevice, keepDevice, pushKey } from "@/lib/hub/bagAlerts";
import { endpointIn, subIn } from "@/lib/hub/webPush";
import { isMember } from "@/lib/member/request";

// A member's device turns its alerts on (POST: where they go, for which coins, whether it wants the signals, and the prices
// it set, Dec 30, 2026) and off (DELETE), Dec 28, 2026. A POST is answered with the prices that were reached since.
// GET: the site's public key, which a browser needs before it may subscribe. Only the coins' numbers and those prices come
// here: never an address or an amount. Turning off asks for no membership, so someone who left can still do it.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const say = (body: object, status = 200): Response => Response.json(body, { status, headers: HEAD });

async function bodyOf(request: NextRequest): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 6_000) return null;
  try {
    const got: unknown = JSON.parse(text);
    return typeof got === "object" && got !== null ? (got as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
async function run(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    console.warn(`[hub] alerts: ${(e as Error)?.message}`);
    return say({ error: "no answer" }, 503);
  }
}

export async function GET(request: NextRequest): Promise<Response> {
  if (!isMember(request)) return say({ error: "members only" }, 403);
  return run(async () => {
    const key = await pushKey();
    return key ? say({ key }) : say({ error: "off" }, 503);
  });
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!isMember(request)) return say({ error: "members only" }, 403);
  return run(async () => {
    const got = await bodyOf(request);
    const sub = subIn(got?.sub);
    if (!sub) return say({ error: "not a device" }, 400);
    const told = await keepDevice(sub, wantsIn(got));
    return told ? say({ on: true, told }) : say({ error: "off" }, 503);
  });
}

export async function DELETE(request: NextRequest): Promise<Response> {
  return run(async () => {
    const e = endpointIn((await bodyOf(request))?.e);
    if (!e) return say({ error: "not a device" }, 400);
    await dropDevice(e);
    return say({ on: false });
  });
}

import type { NextRequest } from "next/server";
import { dropDevice, keepDevice, pushKey } from "@/lib/hub/bagAlerts";
import { endpointIn, subIn } from "@/lib/hub/webPush";
import { isMember } from "@/lib/member/request";

// A member's device turns its Portfolio alerts on (POST: where they go, and for which coins) and off (DELETE), Dec 28, 2026.
// GET: the site's public key, which a browser needs before it may subscribe. Only the coins' numbers come here: never an
// address or an amount. Turning off asks for no membership, so someone who left can still do it.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
const say = (body: object, status = 200): Response => Response.json(body, { status, headers: HEAD });
const MOST_COINS = 200;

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
    const ns = Array.isArray(got?.ns) ? [...new Set(got.ns.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 10_000))].slice(0, MOST_COINS) : [];
    if (!sub) return say({ error: "not a device" }, 400);
    return (await keepDevice(sub, ns)) ? say({ on: true }) : say({ error: "off" }, 503);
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

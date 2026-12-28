import { createHash } from "node:crypto";
import { mailOf, newsSettings, signUp } from "@/lib/newsletter";
import { smartOpen, smartRun } from "@/lib/hub/smartStore";

// The newsletter box's one endpoint (Dec 28, 2026): an email address in, a word out, nothing kept or logged. It makes
// Mailchimp send a mail, so one visitor gets five tries in ten minutes, counted where every server sees it when the site
// has a store, and otherwise on this one.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

const MAX = 5;
const WINDOW_S = 600;
const counts = new Map<string, [n: number, from: number]>();

async function tooMany(request: Request): Promise<boolean> {
  const who = request.headers.get("x-real-ip") ?? "";
  const now = Date.now();
  if (counts.size > 5000) counts.clear();
  const [n, from] = counts.get(who) ?? [0, now];
  const fresh = now - from > WINDOW_S * 1000;
  counts.set(who, fresh ? [1, now] : [n + 1, from]);
  if (!fresh && n >= MAX) return true;
  if (!smartOpen || !who) return false;
  const key = `news:${createHash("sha256").update(who).digest("hex").slice(0, 24)}`;
  return smartRun([["SET", key, 0, "EX", WINDOW_S, "NX"], ["INCR", key]]).then(([, all]) => Number(all) > MAX, () => false);
}

const reply = (status: number, say: "sent" | "bad" | "slow" | "down" | "off") => Response.json({ say }, { status, headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });

export async function POST(request: Request): Promise<Response> {
  const settings = newsSettings(process.env);
  if (!settings) return reply(503, "off");
  // our own page only: browsers say where a post comes from
  const from = request.headers.get("sec-fetch-site");
  if (from !== null && from !== "same-origin") return reply(403, "bad");
  const text = await request.text();
  let post: { email?: unknown; site?: unknown } | null = null;
  try {
    post = text.length <= 1024 ? JSON.parse(text) : null;
  } catch {
    // not JSON
  }
  // the second field is off the screen: only a machine fills it in, and it is told what everyone is told
  if (post?.site) return reply(200, "sent");
  const email = mailOf(post?.email);
  if (!email) return reply(400, "bad");
  if (await tooMany(request)) return reply(429, "slow");
  try {
    const say = await signUp(fetch, settings, email);
    if (say === "down") console.warn("[newsletter] Mailchimp refused the request");
    return reply(say === "sent" ? 200 : say === "bad" ? 400 : 503, say);
  } catch (error) {
    console.warn(`[newsletter] ${(error as Error)?.name}`);
    return reply(503, "down");
  }
}

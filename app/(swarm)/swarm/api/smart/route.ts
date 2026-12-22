import { SmartNo, parseSmartPost, smartPlay } from "@/lib/hub/smartMatch";
import { smartLeaders, smartOpen, smartRun } from "@/lib/hub/smartStore";

// The two-player quiz's one endpoint (joinswarm.ai/smart, Dec 21, 2026): a player's post in, what that player may see of
// the match out (lib/hub/smartMatch.ts), never cached. A match that is over or taken answers 410 with the reason in one
// word, a store that is missing, full or slow 503, and the page says so in plain words. A GET is the leaderboard
// (lib/hub/smartBoard.ts), the same for everyone.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

/** Posts one address may make in 10 s on one server: a game takes about one a second, so this is a dozen at once. */
const MAX = 120;
const WINDOW_MS = 10_000;
let since = 0;
const counts = new Map<string, number>();
/** Kept in memory only, and forgotten every 10 s. */
function tooMany(request: Request): boolean {
  const now = Date.now();
  if (now - since > WINDOW_MS) {
    since = now;
    counts.clear();
  }
  const who = request.headers.get("x-real-ip") ?? "";
  const n = (counts.get(who) ?? 0) + 1;
  counts.set(who, n);
  return n > MAX;
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, max-age=0", "X-Content-Type-Options": "nosniff" } });

/**
 * The leaderboard, kept a minute by the CDN, so a crowd costs the store one command a minute. A page that has just finished
 * a game asks with its code in the address, which the CDN has not kept, and so sees that game counted.
 */
export async function GET(request: Request): Promise<Response> {
  if (!smartOpen) return reply(503, { no: "closed" });
  if (tooMany(request)) return reply(429, { no: "slow" });
  const rows = await smartLeaders().catch(() => null);
  if (!rows) return reply(503, { no: "store" });
  return new Response(JSON.stringify({ rows }), { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600", "X-Content-Type-Options": "nosniff" } });
}

export async function POST(request: Request): Promise<Response> {
  if (!smartOpen) return reply(503, { no: "closed" });
  // our own page only: browsers say where a post comes from
  const from = request.headers.get("sec-fetch-site");
  if (from && from !== "same-origin") return reply(403, { no: "bad" });
  if (tooMany(request)) return reply(429, { no: "slow" });
  const text = await request.text();
  let raw: unknown = null;
  try {
    raw = text.length <= 2048 ? JSON.parse(text) : null;
  } catch {
    // not JSON
  }
  const post = parseSmartPost(raw);
  if (!post) return reply(400, { no: "bad" });
  try {
    return reply(200, await smartPlay({ run: smartRun, now: Date.now, random: Math.random }, post));
  } catch (error) {
    if (error instanceof SmartNo) return reply(410, { no: error.message });
    console.warn(`[quiz] ${(error as Error)?.message}`);
    return reply(503, { no: "store" });
  }
}

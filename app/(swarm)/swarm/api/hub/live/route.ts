import { keepTime } from "@/lib/hub/clock";
import { getLive } from "@/lib/hub/sources-live";

// The hub's live numbers (lib/hub/live.ts): Hyperliquid's mid of every perp and every subnet's alpha price at the
// chain's newest finalized block, about 5.5 KB of JSON (under 3 KB compressed). The page's browser asks about every 9 s while
// its tab is visible (HubClient.tsx, livePoll.ts), so the CDN keeps each answer 5 s and serves it up to 30 s longer
// while it asks for a new one in the background: however many tabs are open, this runs about once per 5 s per CDN
// region, and the reads behind it are kept in each instance's memory (lib/hub/sources-live.ts). Served at
// /swarm/api/hub/... because next.config.ts sends every other new joinswarm.ai path to the 404 page; on the other
// site's host next.config.ts sends /swarm/api/* to joinswarm.ai (307) before this runs.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** The CDN's copy: 5 s, then served while a new one is fetched (30 s more at most). */
const LIVE_CACHE = "public, s-maxage=5, stale-while-revalidate=30";

export async function GET(): Promise<Response> {
  keepTime();
  const body = await getLive();
  const none = !body.hl && !body.bt;
  return new Response(JSON.stringify(body), {
    status: none ? 503 : 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": none ? "public, s-maxage=5" : LIVE_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

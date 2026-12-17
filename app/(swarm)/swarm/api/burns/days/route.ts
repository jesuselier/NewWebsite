import { getBurnsDays } from "@/lib/hub/sources-burns-days";

// The burns page's UTC day rows (joinswarm.ai/burns, Dec 17, 2026; lib/hub/burns.ts BurnsDays): every day's first block
// and counters, and the alpha rows of the newest 2 dates, from the same entries the page reads (hub-burns-day-v1, kept
// for good; lib/hub/sources-burns-days.ts). The page's browser asks only when its newest embedded row is older than
// today's UTC date (once a load, and once more when a UTC midnight passes while it is open), so the CDN keeps each
// answer an hour and serves it up to a day longer while it asks for a new one. Not ISR. Served at /swarm/api/burns/...
// because next.config.ts sends every other new joinswarm.ai path to the 404 page; on the other site's host
// next.config.ts sends /swarm/api/* to joinswarm.ai before this runs.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const DAYS_CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";

/** A new UTC day's first block is asked a minute after midnight at the soonest (finality runs a few blocks behind). */
const FINAL_MS = 60_000;

export async function GET(): Promise<Response> {
  const body = await getBurnsDays(Date.now() - FINAL_MS);
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": DAYS_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

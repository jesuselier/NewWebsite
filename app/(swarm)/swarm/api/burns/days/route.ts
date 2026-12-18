import { daysCache, getBurnsDays } from "@/lib/hub/sources-burns-days";

// The burns page's UTC day rows (joinswarm.ai/burns, Dec 17, 2026; lib/hub/burns.ts BurnsDays): every day's first block
// and counters, and the alpha rows of the newest date and the newest two in a row, from the same entries the page reads
// (hub-burns-day-v1, kept for good; lib/hub/sources-burns-days.ts). The page's browser asks only when its newest embedded
// row is older than today's UTC date (once a load, and once more when a UTC midnight passes while it is open, 90 s
// after it by the chain's clock), with ?d= and that date, so each date is its own CDN entry (the handler reads no query).
// An answer that reaches today is kept an hour and served up to a day longer while the CDN asks for a new one; one that
// does not yet (the new day's first block not read) 30 s (daysCache). Not ISR. Served at /swarm/api/burns/...
// because next.config.ts sends every other new joinswarm.ai path to the 404 page; on the other site's host
// next.config.ts sends /swarm/api/* to joinswarm.ai before this runs.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** A new UTC day's first block is asked a minute after midnight at the soonest (finality runs a few blocks behind). */
const FINAL_MS = 60_000;

export async function GET(): Promise<Response> {
  const body = await getBurnsDays(Date.now() - FINAL_MS);
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": daysCache(body, Date.now()),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

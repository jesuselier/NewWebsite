import { after } from "next/server";
import { rangeSeries, type ChartRange } from "@/lib/hub/bittensorRecent";
import { getBittensor } from "@/lib/hub/sources";
import { getSubnetRange } from "@/lib/hub/sources-subnets";

// One subnet's alpha price in TAO for the screener's chart: ?range=1d (a reading every 300 blocks, about hourly, 25 in
// all) or ?range=1w (every 1,800 blocks, about 6 hours, 29). Served at /swarm/api/hub/... because next.config.ts sends
// every other new joinswarm.ai path to the 404 page. The readings come from lib/hub/sources-subnets.ts (one cached
// archive read per fixed block, shared by every subnet), never from the visitor's browser. A cold range answers within
// about 9 s with what it has (complete: false, cached briefly) and keeps reading after the answer, so the next request
// finds the rest cached. The CDN keeps a complete answer per netuid and range for 5 minutes (1D) or 30 minutes (1W).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUDGET_MS = 9_000;
const KEEP: Record<ChartRange, number> = { "1d": 300, "1w": 1800 };

function json(status: number, body: unknown, cache: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" },
  });
}

export async function GET(request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  const { netuid: raw } = await ctx.params;
  const range = new URL(request.url).searchParams.get("range");
  if (!/^[1-9]\d{0,4}$/.test(raw) || (range !== "1d" && range !== "1w")) return json(400, { error: "bad request" }, "no-store");
  const netuid = Number(raw);
  const snap = await getBittensor();
  if (!snap.ok) return json(503, { error: "unavailable" }, "public, s-maxage=30");
  const row = snap.data.subnets.find((r) => r.netuid === netuid);
  if (!row) return json(404, { error: "no such subnet" }, "public, s-maxage=300");
  const got = await getSubnetRange(range, snap.data.network.block, BUDGET_MS);
  if (!got.complete) after(() => got.rest);
  if (!got.readings.length) return json(503, { error: "unavailable" }, "public, s-maxage=10");
  const s = rangeSeries(got.readings, netuid, row.registeredAt);
  const keep = KEEP[range];
  return json(
    200,
    { netuid, range, complete: got.complete, points: got.blocks, t: s.t, p: s.p, b: s.blocks },
    got.complete ? `public, s-maxage=${keep}, stale-while-revalidate=${keep * 2}` : "public, s-maxage=180",
  );
}

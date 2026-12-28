import { getSubnetNames } from "@/lib/hub/sources-subnet-pages";

// Every subnet's name, address and logo version, the biggest first, for the finder in the Swarm pages' bar (Finder.tsx,
// Dec 27, 2026): asked once, when a visitor opens it. About 9 KB of JSON (3 KB compressed), kept 10 minutes at the CDN,
// the chain snapshot's own window. Served at /swarm/api/hub/... as the hub's other answers are (api/hub/live/route.ts).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(): Promise<Response> {
  const names = await getSubnetNames();
  return Response.json(names, {
    status: names.length ? 200 : 503,
    headers: { "Cache-Control": names.length ? "public, max-age=300, s-maxage=600, stale-while-revalidate=86400" : "public, s-maxage=10", "X-Content-Type-Options": "nosniff" },
  });
}

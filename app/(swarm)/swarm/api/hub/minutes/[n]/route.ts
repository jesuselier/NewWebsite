import { getMinutes } from "@/lib/hub/sources-minutes";

// One subnet's minutes of the last two days (Jan 1, 2027; lib/hub/minutes.ts), asked for by a browser with a 1m chart
// open. Prices anyone may read, like the chart beside it. The browser reads the newest 45 minutes from the chain itself,
// so an answer may be a quarter of an hour old: the CDN keeps it that long at most.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const json = (status: number, body: unknown, cache: string): Response => Response.json(body, { status, headers: { "Cache-Control": cache, "X-Robots-Tag": "noindex" } });

export async function GET(_: Request, { params }: { params: Promise<{ n: string }> }): Promise<Response> {
  const { n } = await params;
  if (!/^[1-9][0-9]{0,3}$/.test(n)) return json(404, { error: "no such chart" }, "no-store");
  try {
    return json(200, await getMinutes(Number(n)), "public, s-maxage=600, stale-while-revalidate=300");
  } catch (e) {
    console.warn(`[hub] minutes ${n}: ${(e as Error)?.message}`);
    return json(503, { error: "no answer" }, "no-store");
  }
}

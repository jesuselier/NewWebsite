import { getHalfDays } from "@/lib/hub/sources-half";

// One subnet's half hours of every whole day since the files were made (Jan 1, 2027; lib/hub/halfHours.ts), asked for by
// a browser with a 30m chart open. Prices anyone may read, like the chart beside it, and a day that is over does not
// change: the CDN keeps an answer for half an hour.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const json = (status: number, body: unknown, keep: number): Response =>
  Response.json(body, { status, headers: { "Cache-Control": keep ? `public, s-maxage=${keep}, stale-while-revalidate=${keep}` : "no-store", "X-Robots-Tag": "noindex" } });

export async function GET(_: Request, { params }: { params: Promise<{ n: string }> }): Promise<Response> {
  const { n } = await params;
  if (!/^[1-9][0-9]{0,3}$/.test(n)) return json(404, { error: "no such chart" }, 0);
  try {
    return json(200, await getHalfDays(Number(n)), 1_800);
  } catch (e) {
    console.warn(`[hub] half hours ${n}: ${(e as Error)?.message}`);
    return json(503, { error: "no answer" }, 0);
  }
}

import { inHurry } from "@/lib/hub/cached";
import { getTermChart } from "@/lib/hub/sources-subnet-pages";

// One chart of the members' terminal (Dec 28, 2026): the candles of a subnet, or of TAO at 0. The same candles stand on
// that subnet's own page and on the price page, which anyone may read, so this may be read by anyone too, and the CDN
// keeps an answer for five minutes: a member who goes through twenty subnets reads what others have asked for already.
// One made of old readings (lib/hub/cached.ts) is kept for half a minute.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const json = (status: number, body: unknown, keep: number): Response =>
  Response.json(body, { status, headers: { "Cache-Control": keep ? `public, s-maxage=${keep}, stale-while-revalidate=${keep}` : "no-store", "X-Robots-Tag": "noindex" } });

export async function GET(_: Request, { params }: { params: Promise<{ n: string }> }): Promise<Response> {
  const { n } = await params;
  if (!/^(0|[1-9][0-9]{0,3})$/.test(n)) return json(404, { error: "no such chart" }, 0);
  try {
    const { got: chart, old } = await inHurry(() => getTermChart(Number(n)));
    return chart ? json(200, chart, old ? 30 : 300) : json(404, { error: "no such chart" }, 300);
  } catch (e) {
    console.warn(`[hub] terminal chart ${n}: ${(e as Error)?.message}`);
    return json(503, { error: "no answer" }, 10);
  }
}

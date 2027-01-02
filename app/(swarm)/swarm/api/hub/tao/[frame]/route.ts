import { packBars } from "@/lib/hub/pastChart";
import { getTaoBars, isShort, shortKeep } from "@/lib/hub/sources-live";
import { MINUTE } from "@/lib/hub/subnetCandles";
import type { Bar } from "@/lib/hub/taoPrice";

// TAO's own candles of a minute and of half an hour (Dec 30, 2026), for the Terminal's 1m and 30m: Hyperliquid's, like
// every TAO price on the site. Asked by a browser only while such a chart is open; the CDN keeps an answer, so this runs
// a few times a minute at most, however many look (lib/hub/sources-live.ts).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const json = (status: number, body: unknown, keep: number): Response =>
  Response.json(body, { status, headers: { "Cache-Control": keep ? `public, s-maxage=${keep}${keep < 60 ? "" : `, stale-while-revalidate=${keep}`}` : "no-store", "X-Robots-Tag": "noindex" } });

export async function GET(_: Request, { params }: { params: Promise<{ frame: string }> }): Promise<Response> {
  const { frame } = await params;
  if (!isShort(frame)) return json(404, { error: "no such chart" }, 0);
  const bars = await getTaoBars(frame);
  return bars ? json(200, frame.endsWith("-old") ? packBars(bars.map(([t, o, h, l, c]): Bar => [t, o, h, l, c]), (frame === "1m-old" ? 1 : 30) * MINUTE) : bars, shortKeep(frame)) : json(503, { error: "no answer" }, 0);
}

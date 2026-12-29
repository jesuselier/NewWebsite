import { after, type NextRequest } from "next/server";
import { NEWS_MS, type NewsView } from "@/lib/hub/news";
import { getTalks } from "@/lib/hub/sources-discord";
import { getNews, newsOn, newsTick } from "@/lib/hub/sources-news";
import { getAccounts } from "@/lib/hub/sources-subnet-pages";
import { bigTrades, growBook } from "@/lib/hub/sources-trades";
import { isMember } from "@/lib/member/request";

// The Terminal's News tile (Dec 29, 2026): what the subnets' teams post on X, what Bittensor announces on its Discord, and
// the past day's big trades, each as it is kept, at once. When X was last asked over three minutes ago, it is asked again
// after this answer (lib/hub/sources-news.ts), one server at a time. For Swarm members only. GET only, not for search engines.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEAD = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<Response> {
  const began = Date.now();
  if (!isMember(request)) return Response.json({ error: "members only" }, { status: 403, headers: HEAD });
  const view = await getNews();
  const [talks, { big, late }] = await Promise.all([getTalks().catch(() => []), bigTrades().catch(() => ({ big: [], late: false }))]);
  if (newsOn() && began - view.at >= NEWS_MS) after(() => getAccounts().then((teams) => newsTick(teams, began + 45_000), () => 0));
  if (late) after(() => growBook(began + 50_000));
  return Response.json({ ...view, talks, big, ...(newsOn() ? {} : { off: true }) } satisfies NewsView, { headers: HEAD });
}

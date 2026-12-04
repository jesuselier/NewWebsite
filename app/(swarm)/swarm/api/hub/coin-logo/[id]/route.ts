import { COIN_ID } from "@/lib/hub/market";
import { coinLogo, getMarket } from "@/lib/hub/sources-market";
import { failures, logoAnswer, missing, noLogo } from "../../logo-response";

// A coin's logo for the crypto heatmap: fetches ONLY for an id of a coin the heatmap shows (the cached CoinPaprika
// ticker set, hub-market-v1), from CoinPaprika's fixed image host on the server (lib/hub/sources-market.ts: fixed URL,
// no redirects, 5 s, 1 MB, raster images only) and answers a 64 x 64 WebP. Something that is not a coin id is a 404. A
// well formed id the heatmap does not show (a coin that left the top 100 between a cached page and its logo request),
// and a coin whose logo is missing or cannot be read, get a 1 x 1 transparent PNG (200, X-Logo: none, cached 10
// minutes, no fetch for the first), as the subnet logo route does: the heatmap shows the coin's monogram instead, and
// the visitor's console shows no failed request. Served at /swarm/api/hub/... because next.config.ts sends every other new joinswarm.ai path to the 404 page.
// Cached for a day per coin, at the CDN and in the Data Cache.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const failed = failures();

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params;
  if (!COIN_ID.test(id)) return missing();
  const market = await getMarket();
  if (!market.ok || !market.data.coins.some((c) => c.id === id)) return noLogo();
  if (failed.recent(id)) return noLogo();
  try {
    return logoAnswer(await coinLogo(id));
  } catch (error) {
    failed.add(id);
    console.warn(`[hub] coin logo ${id}: ${(error as Error)?.message}`);
    return noLogo();
  }
}

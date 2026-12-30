import { monogram } from "@/lib/hub/bittensorScreener";
import { inHurry } from "@/lib/hub/cached";
import { logoPng } from "@/lib/hub/sources-logo";
import { getSubnetOverview } from "@/lib/hub/sources-subnet-pages";
import { unpackShape } from "@/lib/hub/subnetCandles";
import { sameNameAsUs } from "@/lib/hub/subnetPages";
import { priceText, SPANS } from "@/lib/hub/subnetView";
import { shareCard } from "../../../shareCard";

// A subnet's share picture (Dec 27, 2026, drawn by api/hub/shareCard.tsx). The numbers are its page's own, every source
// cached, and none of them waited for: the app that asks gives a picture a few seconds.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  const { netuid } = await ctx.params;
  if (!/^[1-9]\d{0,4}$/.test(netuid)) return new Response(null, { status: 404 });
  const { got: { items, taoUsd } } = await inHurry(() => getSubnetOverview());
  const x = items.find((s) => s.n === Number(netuid));
  if (!x || x.px === null || taoUsd === null) return new Response(null, { status: 404, headers: { "Cache-Control": "public, s-maxage=60" } });
  return shareCard({
    mark: await logoPng(x.n),
    letters: monogram(x.name),
    name: x.name,
    line: sameNameAsUs(x.name) ? `Bittensor subnet ${x.n}. Not the Swarm trading group` : `Bittensor subnet ${x.n}`,
    price: priceText(x.px * taoUsd, "usd"),
    moves: SPANS.flatMap((k, i) => {
      const d = x.usd.sp[i]?.[2];
      return d === undefined ? [] : [{ label: { "1d": "24 hours", "7d": "7 days", "30d": "30 days" }[k], d }];
    }),
    bars: unpackShape(x.usd.shape),
    where: "joinswarm.ai/subnets",
  });
}

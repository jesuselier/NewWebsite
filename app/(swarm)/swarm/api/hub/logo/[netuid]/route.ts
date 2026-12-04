import { cached } from "@/lib/hub/cached";
import { fetchLogo, logoImage } from "@/lib/hub/bittensorLogo";
import { getSubnetIdentities } from "@/lib/hub/sources-subnets";
import { failures, logoAnswer, missing, noLogo } from "../../logo-response";

// A subnet's logo for the screener: looks up ONLY this netuid's logo URL in its on-chain identity (never a URL from the
// request), fetches it on the server with the guards in lib/hub/bittensorLogo.ts, and answers a 64 x 64 WebP. A subnet
// whose logo cannot be fetched or read gets a 1 x 1 transparent PNG (200, X-Logo: none, cached 10 minutes): the table
// shows the subnet's monogram instead, and the visitor's console shows no failed request. A netuid that is not one is a
// 404. Served at /swarm/api/hub/... because
// next.config.ts sends every other new joinswarm.ai path to the 404 page. The image is cached for a day per netuid and
// URL (a new URL on chain is a new entry), at the CDN and in the Data Cache.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const failed = failures();

const logoCached = cached(
  async (netuid: number, url: string): Promise<{ type: string; b64: string }> => {
    void netuid; // part of the cache key
    const { bytes, type } = await fetchLogo(url);
    const img = await logoImage(bytes, type);
    return { type: img.type, b64: Buffer.from(img.body).toString("base64") };
  },
  ["hub-bt-logo-v1"],
  { revalidate: 86400, tags: ["hub-bt-logo"] },
);

export async function GET(_request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  const { netuid: raw } = await ctx.params;
  if (!/^[1-9]\d{0,4}$/.test(raw) || Number(raw) > 65535) return missing();
  const ids = await getSubnetIdentities();
  const id = ids.ok && Object.hasOwn(ids.data, raw) ? ids.data[raw] : undefined;
  const url = id && typeof id.logo === "string" ? id.logo : null;
  if (!url) return noLogo();
  if (failed.recent(url)) return noLogo();
  try {
    return logoAnswer(await logoCached(Number(raw), url));
  } catch (error) {
    failed.add(url);
    console.warn(`[hub] logo SN${raw}: ${(error as Error)?.message}`);
    return noLogo();
  }
}

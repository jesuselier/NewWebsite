import { cached } from "@/lib/hub/cached";
import { LOGO_BUDGET_MS, fetchLogo, logoImage, siteIcon } from "@/lib/hub/bittensorLogo";
import { getSubnetIdentities } from "@/lib/hub/sources-subnets";
import { failures, logoAnswer, missing, noLogo, revalidated } from "../../logo-response";

// A subnet's logo for the screener, the subnet heatmap's tiles and both Bubbles fields: looks up ONLY this netuid's
// on-chain identity (never a URL from the request: the page's ?v= is a cache version, not read here), fetches its logo
// URL on the server with the guards in lib/hub/bittensorLogo.ts, else (Dec 16, 2026) the icon its on-chain website
// names in its page's head, and answers a 96 x 96 WebP (a light logo on a dark square, logoBacking). A subnet with
// neither, or whose images cannot be fetched or read, gets a 1 x 1 transparent PNG (200, X-Logo: none, an hour at the
// CDN): the page shows the monogram instead, and the visitor's console shows no failed request. A netuid that is not
// one is a 404. Served at /swarm/api/hub/... because next.config.ts sends every other new joinswarm.ai path to the 404
// page. The image is cached for a day per netuid and URLs (a new URL on chain is a new entry), in the Data Cache, at
// the CDN and in the browser; after that day a browser that still holds the same bytes gets an empty 304 (Dec 20, 2026:
// the answer's ETag, logo-response.ts revalidated).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const failed = failures();

const logoCached = cached(
  async (netuid: number, logo: string, web: string): Promise<{ type: string; b64: string }> => {
    void netuid; // part of the cache key
    // one budget for the whole chain (the route may run 15 s)
    const signal = AbortSignal.timeout(LOGO_BUDGET_MS);
    let last: unknown = null;
    if (logo) {
      try {
        const { bytes, type } = await fetchLogo(logo, signal);
        const img = await logoImage(bytes, type);
        return { type: img.type, b64: Buffer.from(img.body).toString("base64") };
      } catch (e) {
        last = e;
      }
    }
    if (web) {
      try {
        const img = await siteIcon(web, signal);
        return { type: img.type, b64: Buffer.from(img.body).toString("base64") };
      } catch (e) {
        last = e;
      }
    }
    throw last instanceof Error ? last : new Error("logo: none");
  },
  ["hub-bt-logo-v2"],
  { revalidate: 86400, tags: ["hub-bt-logo"] },
);

export async function GET(request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  const { netuid } = await ctx.params;
  // the browser's copy, when its If-None-Match names this answer's ETag: a 304 with no body (only that header is read)
  return revalidated(await answer(netuid), request.headers.get("if-none-match"));
}

/** This netuid's answer: its logo, the "no logo" image, or a 404. */
async function answer(raw: string): Promise<Response> {
  if (!/^[1-9]\d{0,4}$/.test(raw) || Number(raw) > 65535) return missing();
  const ids = await getSubnetIdentities();
  const id = ids.ok && Object.hasOwn(ids.data, raw) ? ids.data[raw] : undefined;
  const logo = id && typeof id.logo === "string" ? id.logo : "";
  const web = id && typeof id.web === "string" ? id.web : "";
  if (!logo && !web) return noLogo();
  const key = `${logo} ${web}`;
  if (failed.recent(key)) return noLogo();
  try {
    return logoAnswer(await logoCached(Number(raw), logo, web));
  } catch (error) {
    failed.add(key);
    console.warn(`[hub] logo SN${raw}: ${(error as Error)?.message}`);
    return noLogo();
  }
}

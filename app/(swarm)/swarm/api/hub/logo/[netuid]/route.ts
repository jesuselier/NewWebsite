import { logoCached } from "@/lib/hub/sources-logo";
import { getSubnetIdentities } from "@/lib/hub/sources-subnets";
import { failures, logoAnswer, missing, noLogo } from "../../logo-response";

// A subnet's logo for the screener, the subnet heatmap's tiles and both Bubbles fields: looks up ONLY this netuid's
// on-chain identity (never a URL from the request: the page's ?v= is a cache version, not read here), fetches its logo
// URL on the server with the guards in lib/hub/bittensorLogo.ts, else (Dec 16, 2026) the icon its on-chain website
// names in its page's head, and answers a 96 x 96 WebP (a light logo on a dark square, logoBacking). A subnet with
// neither, or whose images cannot be fetched or read, gets a 1 x 1 transparent PNG (200, X-Logo: none, an hour at the
// CDN): the page shows the monogram instead, and the visitor's console shows no failed request. A netuid that is not
// one is a 404. Served at /swarm/api/hub/... because next.config.ts sends every other new joinswarm.ai path to the 404
// page. The image (lib/hub/sources-logo.ts) is cached for a day per netuid and URLs (a new URL on chain is a new entry), in the Data Cache, at
// the CDN and in the browser.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

const failed = failures();

export async function GET(_request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  const { netuid: raw } = await ctx.params;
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

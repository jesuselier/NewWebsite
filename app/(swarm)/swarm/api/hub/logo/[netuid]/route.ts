import { unstable_cache } from "next/cache";
import { fetchLogo, logoImage } from "@/lib/hub/bittensorLogo";
import { getSubnetIdentities } from "@/lib/hub/sources-subnets";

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

const HEADERS = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" };
const FOUND = "public, s-maxage=86400, stale-while-revalidate=604800";
const MISSING = "public, s-maxage=600";
/** A 1 x 1 transparent PNG: "no logo" (ScreenerLogo.tsx shows the monogram for an image 1 px wide). */
const NO_LOGO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
/** A URL that failed is not fetched again by this instance for 10 minutes. */
const FAILED_FOR_MS = 600_000;
const failed = new Map<string, number>();

const logoCached = unstable_cache(
  async (netuid: number, url: string): Promise<{ type: string; b64: string }> => {
    void netuid; // part of the cache key
    const { bytes, type } = await fetchLogo(url);
    const img = await logoImage(bytes, type);
    return { type: img.type, b64: Buffer.from(img.body).toString("base64") };
  },
  ["hub-bt-logo-v1"],
  { revalidate: 86400, tags: ["hub-bt-logo"] },
);

function missing(): Response {
  return new Response(null, { status: 404, headers: { ...HEADERS, "Cache-Control": MISSING } });
}

function noLogo(): Response {
  return new Response(new Uint8Array(NO_LOGO), { status: 200, headers: { ...HEADERS, "Content-Type": "image/png", "Cache-Control": MISSING, "X-Logo": "none" } });
}

export async function GET(_request: Request, ctx: { params: Promise<{ netuid: string }> }): Promise<Response> {
  const { netuid: raw } = await ctx.params;
  if (!/^[1-9]\d{0,4}$/.test(raw) || Number(raw) > 65535) return missing();
  const ids = await getSubnetIdentities();
  const id = ids.ok && Object.hasOwn(ids.data, raw) ? ids.data[raw] : undefined;
  const url = id && typeof id.logo === "string" ? id.logo : null;
  if (!url) return noLogo();
  const until = failed.get(url);
  if (until && until > Date.now()) return noLogo();
  try {
    const img = await logoCached(Number(raw), url);
    if (img.type !== "image/webp" && !/^image\/(png|jpeg|gif)$/.test(img.type)) return noLogo();
    return new Response(new Uint8Array(Buffer.from(img.b64, "base64")), {
      status: 200,
      headers: { ...HEADERS, "Content-Type": img.type, "Cache-Control": FOUND },
    });
  } catch (error) {
    failed.set(url, Date.now() + FAILED_FOR_MS);
    if (failed.size > 500) failed.delete(failed.keys().next().value as string);
    console.warn(`[hub] logo SN${raw}: ${(error as Error)?.message}`);
    return noLogo();
  }
}

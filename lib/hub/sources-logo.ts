import "server-only";
import { LOGO_BUDGET_MS, fetchLogo, logoImage, siteIcon } from "./bittensorLogo";
import { cached } from "./cached";
import { getSubnetIdentities } from "./sources-subnets";

// A subnet's logo, fetched with the guards in bittensorLogo.ts and kept a day: the logo route's (api/hub/logo/[netuid])
// and, since Dec 27, 2026, the share picture's (api/hub/subnet/[netuid]/card).

export const logoCached = cached(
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

/** The same logo as a PNG data URL, for a picture drawn on the server (it reads no WebP); null: none, or it failed. */
export async function logoPng(netuid: number): Promise<string | null> {
  try {
    const ids = await getSubnetIdentities();
    const id = ids.ok ? ids.data[netuid] : undefined;
    if (!id?.logo && !id?.web) return null;
    const { b64 } = await logoCached(netuid, id.logo ?? "", id.web ?? "");
    const { default: sharp } = await import("sharp");
    return `data:image/png;base64,${(await sharp(Buffer.from(b64, "base64")).png().toBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

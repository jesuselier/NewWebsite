import "server-only";
import kept from "./subnetLogos.json";
import { LOGO_BUDGET_MS, LOGO_PX, fetchLogo, logoImage, siteIcon } from "./bittensorLogo";
import { cached } from "./cached";
import { getBittensor } from "./sources";
import { getSubnetIdentities } from "./sources-subnets";
import { KEPT_LOGOS } from "./subnetLogos";

// A subnet's logo, fetched with the guards in bittensorLogo.ts and kept a day: the logo route's (api/hub/logo/[netuid])
// and, since Dec 27, 2026, the share picture's (api/hub/subnet/[netuid]/card).

export const logoCached = cached(
  async (netuid: number, logo: string, web: string, px?: number): Promise<{ type: string; b64: string }> => {
    void netuid; // part of the cache key
    // one budget for the whole chain (the route may run 15 s)
    const signal = AbortSignal.timeout(LOGO_BUDGET_MS);
    let last: unknown = null;
    if (logo) {
      try {
        const { bytes, type } = await fetchLogo(logo, signal);
        const img = await logoImage(bytes, type, px ?? LOGO_PX);
        return { type: img.type, b64: Buffer.from(img.body).toString("base64") };
      } catch (e) {
        last = e;
      }
    }
    if (web) {
      try {
        const img = await siteIcon(web, signal, px ?? LOGO_PX);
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

/** The copy we keep of a logo the chain does not have (subnetLogos.ts), while the same subnet holds the number. */
async function keptLogo(netuid: number): Promise<{ type: string; b64: string } | null> {
  const reg = KEPT_LOGOS.get(netuid);
  const b64 = (kept as Record<string, string>)[netuid];
  if (reg === undefined || !b64) return null;
  const snap = await getBittensor();
  return snap.ok && snap.data.subnets.some((r) => r.netuid === netuid && r.registeredAt === reg) ? { type: "image/webp", b64 } : null;
}

/** A subnet's logo: the one its team put on the chain, else the copy we keep, else its website's icon. Null: none of
 * them is there; throws when there was one to fetch and it failed. `px`: 192, or nothing for 96. */
export async function subnetLogo(netuid: number, id: { logo?: string; web?: string } | undefined, px?: number): Promise<{ type: string; b64: string } | null> {
  const ours = await keptLogo(netuid);
  const logo = id?.logo ?? "";
  const web = ours ? "" : (id?.web ?? "");
  if (!logo && !web) return ours;
  try {
    return await (px ? logoCached(netuid, logo, web, px) : logoCached(netuid, logo, web));
  } catch (error) {
    if (ours) return ours;
    throw error;
  }
}

/** The same logo as a PNG data URL, for a picture drawn on the server (it reads no WebP); null: none, or it failed. */
export async function logoPng(netuid: number): Promise<string | null> {
  try {
    const ids = await getSubnetIdentities();
    const id = ids.ok ? ids.data[netuid] : undefined;
    const got = await subnetLogo(netuid, id, 192);
    if (!got) return null;
    const { default: sharp } = await import("sharp");
    return `data:image/png;base64,${(await sharp(Buffer.from(got.b64, "base64")).png().toBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

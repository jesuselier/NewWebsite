import "server-only";
import kept from "./subnetLogos.json";
import { logoOf } from "./bittensorScreener";
import { LOGO_BUDGET_MS, LOGO_PX, fetchLogo, logoImage, siteIcon } from "./bittensorLogo";
import { cached } from "./cached";
import { getBittensor } from "./sources";
import { getSubnetIdentities } from "./sources-subnets";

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

/** Our own copy of a logo (scripts/build-subnet-logos.mjs), while the same subnet holds the number. `now`: its team's
 * links on the chain are still those it was made from; `px`: its size. */
type Kept = { type: string; b64: string; now: boolean; px: number };
async function keptLogo(netuid: number, id: { logo?: string; web?: string } | undefined): Promise<Kept | null> {
  const [reg, version, px, b64] = (kept as unknown as Record<string, [number, string, number, string]>)[netuid] ?? [];
  if (reg === undefined || version === undefined || px === undefined || !b64) return null;
  const snap = await getBittensor();
  if (!snap.ok || !snap.data.subnets.some((r) => r.netuid === netuid && r.registeredAt === reg)) return null;
  return { type: "image/webp", b64, now: logoOf(netuid, id) === version, px };
}

/** A subnet's logo: our own copy at once while its team has not changed its links, else the one its team put on the
 * chain, else our copy, else its website's icon. Null: none of them is there; throws when there was one to fetch and it
 * failed. `px`: 192, or nothing for 96. */
export async function subnetLogo(netuid: number, id: { logo?: string; web?: string } | undefined, px?: number): Promise<{ type: string; b64: string } | null> {
  const copy = await keptLogo(netuid, id);
  const ours = copy ? { type: copy.type, b64: copy.b64 } : null;
  if (copy?.now && copy.px >= (px ?? LOGO_PX)) return ours;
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

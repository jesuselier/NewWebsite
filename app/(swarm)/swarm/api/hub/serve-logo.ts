import { subnetLogo } from "@/lib/hub/sources-logo";
import { getSubnetIdentities } from "@/lib/hub/sources-subnets";
import { failures, logoAnswer, missing, noLogo } from "./logo-response";

// The two logo routes' one answer (logo/[netuid] at 96 px, logo/[netuid]/big at 192 px for the places that draw it
// large). Not a route itself (only route.ts files are).

const failed = failures();

export async function serveLogo(raw: string, px?: number): Promise<Response> {
  if (!/^[1-9]\d{0,4}$/.test(raw) || Number(raw) > 65535) return missing();
  const ids = await getSubnetIdentities();
  const id = ids.ok && Object.hasOwn(ids.data, raw) ? ids.data[raw] : undefined;
  const key = `${raw} ${id?.logo ?? ""} ${id?.web ?? ""}`;
  if (failed.recent(key)) return noLogo();
  try {
    const got = await subnetLogo(Number(raw), id, px);
    return got ? logoAnswer(got) : noLogo();
  } catch (error) {
    failed.add(key);
    console.warn(`[hub] logo SN${raw}: ${(error as Error)?.message}`);
    return noLogo();
  }
}

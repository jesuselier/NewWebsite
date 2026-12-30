import { whopSettings } from "@/lib/member/session";
import { discordReads, keyKind, keyWorks } from "@/lib/member/whop";

// Does Whop take the API key this site holds (Dec 28, 2026)? A setting can be read by nobody once it is saved, so this says
// in a word whether it works, and what kind of thing was pasted when it does not; never any part of it. The CDN keeps the
// answer for five minutes, and a new deployment asks anew. `discord`: whether the key may read if a member's Discord is
// connected (its member:basic:read permission), for the notice under the bar (Dec 30, 2026).
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(): Promise<Response> {
  const set = whopSettings(process.env);
  const [key, discord] = set ? await Promise.all([keyWorks(set.products[0], set.apiKey), discordReads(set.apiKey)]) : ["not set" as const, undefined];
  return Response.json({ key, ...(set && key !== "ok" ? { looksLike: keyKind(set.apiKey) } : {}), discord }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=300" } });
}

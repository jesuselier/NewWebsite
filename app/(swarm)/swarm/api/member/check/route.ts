import { whopSettings } from "@/lib/member/session";
import { keyKind, keyWorks } from "@/lib/member/whop";

// Does Whop take the API key this site holds (Dec 28, 2026)? A setting can be read by nobody once it is saved, so this says
// in a word whether it works, and what kind of thing was pasted when it does not; never any part of it. The CDN keeps the
// answer for five minutes, and a new deployment asks anew.
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(): Promise<Response> {
  const set = whopSettings(process.env);
  const key = set ? await keyWorks(set.products[0], set.apiKey) : "not set";
  return Response.json(set && key !== "ok" ? { key, looksLike: keyKind(set.apiKey) } : { key }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=300" } });
}

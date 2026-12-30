import { joinAt, joinKeep } from "@/lib/hub/joinWhop";

// "Join Swarm", from every page: on to Swarm's page on Whop (lib/hub/joinWhop.ts says which, and why it goes through
// here). The CDN keeps the answer, so a click does not wait for a server to start.
export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  const now = Date.now();
  const keep = joinKeep(now);
  return new Response(null, {
    status: 307,
    headers: { Location: joinAt(now, new URL(request.url).search), "Cache-Control": keep ? `public, max-age=0, s-maxage=${keep}` : "no-store", "X-Robots-Tag": "noindex" },
  });
}

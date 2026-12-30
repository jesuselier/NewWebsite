import { smartOpen } from "@/lib/hub/smartStore";
import { storyPaths } from "@/lib/hub/subnetPages";
import { SWARM_ORIGIN } from "@/lib/swarm";
import pages from "@/lib/swarm-pages.json";

// Served as joinswarm.ai/sitemap.xml through a host rewrite in next.config.ts. The front page and
// Bittensor's price (/bittensor, which is live data) have no honest lastmod and get none; /hub (Dec 28, 2026) is what the members' hub holds. The static pages (the pitch at /join and the legal pages) and
// their dates come from lib/swarm-pages.json, which scripts/build-swarm-site.mjs updates only when a page really changes.
// The burns page (/burns, Dec 17, 2026) the gamma page (/gamma, Dec 21, 2026) and the Venice page (/venice, Dec 28, 2026) are chain data too: no lastmod either.
// The subnet pages (Dec 26, 2026) are too: the list, and every subnet whose words are written (the others are noindex).
// The quiz (/smart) is listed once the store its games live in is set up.
export const dynamic = "force-static";

type Entry = { path: string; lastmod?: string };

export function GET() {
  const entries: Entry[] = [{ path: "/" }, { path: "/bittensor" }, { path: "/hub" }, { path: "/whales" }, { path: "/terminal" }, { path: "/trending" }, { path: "/portfolio" }, { path: "/crypto" }, { path: "/burns" }, { path: "/gamma" }, { path: "/venice" }, ...(smartOpen ? [{ path: "/smart" }] : []), { path: "/tierlist" }, { path: "/subnets" }, { path: "/subnets/scores" }, ...storyPaths().map((path) => ({ path })), ...pages.filter((p) => p.path !== "/")];
  const urls = entries
    .map((p) => `<url>\n<loc>${SWARM_ORIGIN}${p.path}</loc>\n${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>\n` : ""}</url>`)
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}

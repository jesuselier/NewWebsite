// The static legal pages (public/swarm-site) bypass the Next.js layouts, so it loads the same
// Vercel Analytics loader as the tier list from here.
export const dynamic = "force-static";

export { GET } from "../../tier-list-analytics.js/route";

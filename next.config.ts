import type { NextConfig } from "next";

// joinswarm.ai (with or without www) serves Swarm's front page at / (app/(swarm)/swarm/front), the Swarm members' data hub
// at /hub (app/(swarm)/swarm/hub for everyone else; proxy.ts shows a member the hub itself) and the static legal pages in
// public/swarm-site (built by scripts/build-swarm-site.mjs) at /terms, /privacy and /refunds. /welcome is where Whop's
// checkout sends buyers (app/(swarm)/swarm/welcome, Dec 30, 2026). martinezaccess.com keeps every existing route.
const SWARM_HOST = [{ type: "host" as const, value: "(?:www\\.)?joinswarm\\.ai" }];
const SITE_HOST = [{ type: "host" as const, value: "(?:www\\.)?martinezaccess\\.com" }];

/** The same name that Next writes on <html> (data-dpl-id). */
const VERSION = process.env.NEXT_DEPLOYMENT_ID || process.env.VERCEL_DEPLOYMENT_ID;

const nextConfig: NextConfig = {
  // the days of notes that came with the site (lib/hub/sources-deeds.ts), and the biggest wallets' past (lib/hub/whaleBooks.ts), are files their functions open by name
  outputFileTracingIncludes: { "/swarm/api/hub/deeds/*": ["./data/deeds/*"], "/swarm/api/hub/minutes/*": ["./data/minutes/*"], "/swarm/api/hub/whales/books": ["./data/books/*"] },
  async headers() {
    return [
      // Which version of the site an answer comes from: a page left open while a newer one goes out loads itself again when
      // nobody is using it (lib/hub/newer.ts). Vercel names each version while it builds.
      ...(VERSION ? [{ source: "/swarm/api/hub/:path*", headers: [{ key: "X-Site", value: VERSION }] }] : []),
      // The hub's coin logos (public/swarm/coins/<version>/<NAME>.webp) and the BTCC ad's (public/swarm/coins/btcc-v1): a
      // file never changes under its version folder (a changed file gets a new folder instead), so browsers and the CDN
      // keep it a year. Next serves public files with max-age=0 otherwise. Never on martinezaccess.com, which redirects
      // these paths to joinswarm.ai.
      {
        source: "/swarm/coins/:v/:file",
        missing: SITE_HOST,
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // The same for the older prices the Terminal's charts go back to (public/swarm/past/<version>,
      // scripts/build-past-seed.mjs).
      {
        source: "/swarm/past/:v/:file",
        missing: SITE_HOST,
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // and for the half hours of their 30m candles (public/swarm/half/<version>, scripts/build-half-seed.mjs)
      {
        source: "/swarm/half/:v/:file",
        missing: SITE_HOST,
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // and for the pictures a trade's card can have (public/swarm/pnl/<version>, lib/hub/pnl.ts)
      {
        source: "/swarm/pnl/:v/:file",
        missing: SITE_HOST,
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
  async redirects() {
    return [
      // Swarm has its own domain.
      {
        source: "/swarm",
        has: SITE_HOST,
        destination: "https://www.joinswarm.ai/",
        permanent: false,
      },
      { source: "/swarm-site/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // The hub's internal path never renders on martinezaccess.com either.
      { source: "/swarm/hub", has: SITE_HOST, destination: "https://www.joinswarm.ai/hub", permanent: false },
      // nor the front page's (Dec 30, 2026), which is joinswarm.ai/, nor the price page's
      { source: "/swarm/front", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      { source: "/swarm/price", has: SITE_HOST, destination: "https://www.joinswarm.ai/bittensor", permanent: false },
      // Nor the burns page's (Dec 17, 2026): its own address is joinswarm.ai/burns. This host's /burns has no rule, so it
      // stays this site's own 404.
      { source: "/swarm/burns", has: SITE_HOST, destination: "https://www.joinswarm.ai/burns", permanent: false },
      // nor the gamma page's (Dec 21, 2026), the same way
      { source: "/swarm/gamma", has: SITE_HOST, destination: "https://www.joinswarm.ai/gamma", permanent: false },
      // nor the Venice page's (Dec 28, 2026)
      { source: "/swarm/venice", has: SITE_HOST, destination: "https://www.joinswarm.ai/venice", permanent: false },
      // The quiz is off the site (Jesus, Dec 30, 2026: "Quiz is bloat imo. We should probably just take it off"). Its
      // address was shared on X, so it still leads to the front page, here and on joinswarm.ai below.
      { source: "/swarm/smart", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // nor the tier list's (Dec 24, 2026), page and files
      { source: "/swarm/tierlist", has: SITE_HOST, destination: "https://www.joinswarm.ai/tierlist", permanent: false },
      { source: "/swarm/tier-list/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/tierlist", permanent: false },
      // nor the subnet pages' (Dec 26, 2026), the list and each subnet's own
      { source: "/swarm/subnets/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/subnets/:path*", permanent: false },
      // nor whale watch's and the terminal's (Dec 28, 2026), which are for Swarm members, nor a new member's first page (Dec 30)
      { source: "/swarm/:page(whales|terminal|trending|portfolio|crypto|affiliate|welcome)", has: SITE_HOST, destination: "https://www.joinswarm.ai/:page", permanent: false },
      // Nor do the hub's data routes (subnet history and logos), which only the hub's own page asks for. Not the two
      // that Vercel's clock asks for (vercel.json): it goes to an address of its own choosing and follows no redirect.
      { source: "/swarm/api/:path((?!hub/(?:news|whales)/tick$).*)", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // Nor the hub's coin logo files (public/swarm/coins, scripts/refresh-coin-logos.mjs), nor the BTCC ad bubble's logo
      // files beside them (public/swarm/coins/btcc-v1, lib/hub/charts/bubbleAd.ts).
      { source: "/swarm/coins/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      { source: "/swarm/past/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      { source: "/swarm/half/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      { source: "/swarm/pnl/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // On joinswarm.ai the front page lives at /, the hub at /hub, the legal pages at /terms, /privacy and /refunds, and the
      // checkout's return page at /welcome.
      { source: "/swarm", has: SWARM_HOST, destination: "/", permanent: true },
      { source: "/index.html", has: SWARM_HOST, destination: "/", permanent: true },
      // The pitch page is gone (Jesus, Jan 1, 2027: "I actually don't like the /join page at all. I think the main page
      // joinswarm.ai is fine"). Its address is in members' affiliate links (/join?a=name), so it leads to the front page,
      // which hands the code on to Whop (the redirect keeps the query). Temporary, so that no browser remembers it for good.
      { source: "/join", has: SWARM_HOST, destination: "/", permanent: false },
      { source: "/swarm-site/index.html", has: SWARM_HOST, destination: "/", permanent: false },
      // temporary: until Dec 28, 2026 this said "/" for good, which some browsers still remember
      { source: "/swarm/hub", has: SWARM_HOST, destination: "/hub", permanent: false },
      { source: "/swarm/front", has: SWARM_HOST, destination: "/", permanent: true },
      { source: "/swarm/price", has: SWARM_HOST, destination: "/bittensor", permanent: true },
      { source: "/swarm/burns", has: SWARM_HOST, destination: "/burns", permanent: true },
      { source: "/swarm/gamma", has: SWARM_HOST, destination: "/gamma", permanent: true },
      { source: "/swarm/venice", has: SWARM_HOST, destination: "/venice", permanent: true },
      // the quiz's old address; temporary, so that no browser remembers it for good
      { source: "/smart", has: SWARM_HOST, destination: "/", permanent: false },
      { source: "/swarm/smart", has: SWARM_HOST, destination: "/", permanent: false },
      { source: "/swarm/tierlist", has: SWARM_HOST, destination: "/tierlist", permanent: true },
      { source: "/swarm/subnets/:path*", has: SWARM_HOST, destination: "/subnets/:path*", permanent: true },
      { source: "/swarm/:page(whales|terminal|trending|portfolio|crypto|affiliate|welcome)", has: SWARM_HOST, destination: "/:page", permanent: true },
      // the tool's old spelling, for anyone who types it here
      { source: "/tier-list", has: SWARM_HOST, destination: "/tierlist", permanent: false },
      { source: "/swarm-site/:page(terms|privacy|refunds|welcome).html", has: SWARM_HOST, destination: "/:page", permanent: true },
      // joinswarm.ai/tao, a short link to TAO's price (Dec 14, 2026)
      { source: "/tao", has: SWARM_HOST, destination: "/bittensor", permanent: false },
    ];
  },
  async rewrites() {
    return {
      // beforeFiles so these override the martinezaccess.com files at the same paths.
      beforeFiles: [
        // the front page says what Swarm is (Dec 30, 2026); Bittensor's price, free, is at /bittensor; the hub is at /hub, for members (proxy.ts)
        { source: "/", has: SWARM_HOST, destination: "/swarm/front" },
        { source: "/bittensor", has: SWARM_HOST, destination: "/swarm/price" },
        { source: "/hub", has: SWARM_HOST, destination: "/swarm/hub" },
        // the burns page (Dec 17, 2026): its own page, reached from the hub's Burns links
        { source: "/burns", has: SWARM_HOST, destination: "/swarm/burns" },
        // the gamma page (Dec 21, 2026), the same way
        { source: "/gamma", has: SWARM_HOST, destination: "/swarm/gamma" },
        // Venice AI's burns (Dec 28, 2026), the same way
        { source: "/venice", has: SWARM_HOST, destination: "/swarm/venice" },
        // the tier list (Dec 24, 2026), the same way
        { source: "/tierlist", has: SWARM_HOST, destination: "/swarm/tierlist" },
        // the subnet pages (Dec 26, 2026): the list, and one page for each subnet ("/subnets/64-chutes"),
        // and every score side by side ("/subnets/scores", Dec 28, 2026)
        { source: "/subnets", has: SWARM_HOST, destination: "/swarm/subnets" },
        { source: "/subnets/:slug(scores|[1-9][0-9]{0,4}(?:-[a-z0-9-]*)?)", has: SWARM_HOST, destination: "/swarm/subnets/:slug" },
        // whale watch and the members' terminal (Dec 28, 2026), and where a new buyer gets into the Discord (Dec 30)
        { source: "/:page(whales|terminal|trending|portfolio|crypto|affiliate|welcome)", has: SWARM_HOST, destination: "/swarm/:page" },
        { source: "/:page(terms|privacy|refunds)", has: SWARM_HOST, destination: "/swarm-site/:page.html" },
        { source: "/robots.txt", has: SWARM_HOST, destination: "/swarm/robots.txt" },
        { source: "/sitemap.xml", has: SWARM_HOST, destination: "/swarm/sitemap.xml" },
        { source: "/favicon.ico", has: SWARM_HOST, destination: "/brand/swarm/icons/favicon.ico" },
        // Apple Pay for a checkout of Whop's on this site (none since Jan 1, 2027): Whop's domain association file (scripts/build-swarm-site.mjs), served
        // only on joinswarm.ai, with a 200 and no redirect, as Apple requires.
        {
          source: "/.well-known/apple-developer-merchantid-domain-association",
          has: SWARM_HOST,
          destination: "/swarm-site/apple-developer-merchantid-domain-association",
        },
        // Keep last. Every other joinswarm.ai path gets the Swarm 404 page with a real 404 status (not a redirect
        // home, which Google treats as a soft 404), so martinezaccess.com pages and files never render under the
        // Swarm domain. beforeFiles rewrites keep matching after a hit, so the destinations above are excluded too.
        {
          source:
            "/:path((?!_next/|_vercel/|brand/|swarm-site/|swarm/|swarm-analytics\\.js$|bittensor$|hub$|whales$|terminal$|trending$|portfolio$|crypto$|affiliate$|burns$|gamma$|venice$|tierlist$|subnets$|subnets/scores$|subnets/[1-9][0-9]{0,4}(?:-[a-z0-9-]*)?$|terms$|privacy$|refunds$|welcome$|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|\\.well-known/apple-developer-merchantid-domain-association$).+)",
          has: SWARM_HOST,
          destination: "/swarm/page-not-found",
        },
      ],
      afterFiles: [
        // The tier list moved to joinswarm.ai/tierlist (Dec 24, 2026): this page takes a visitor and their saved list there.
        { source: "/tier-list", destination: "/tier-list-moved.html" },
        // Preview deployments show Swarm's front page at /swarm and the hub at /swarm/hub (the two production hosts redirect both).
        { source: "/swarm", destination: "/swarm/front" },
      ],
      fallback: [],
    };
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "i.ytimg.com" },
      { protocol: "https", hostname: "i1.ytimg.com" },
      { protocol: "https", hostname: "i2.ytimg.com" },
      { protocol: "https", hostname: "i3.ytimg.com" },
      { protocol: "https", hostname: "i4.ytimg.com" },
      // the subnets' teams as X shows them, next to their posts in the Terminal (Dec 29, 2026; lib/hub/news.ts faceUrl)
      { protocol: "https", hostname: "pbs.twimg.com", pathname: "/profile_images/**", search: "" },
    ],
  },
};

export default nextConfig;

import type { NextConfig } from "next";

// joinswarm.ai (with or without www) serves the Swarm data hub at / (app/(swarm)/swarm/hub) and the static Swarm pitch
// page in public/swarm-site (built by scripts/build-swarm-site.mjs) at /join, with its legal pages and /welcome (where the
// embedded Whop checkout sends buyers). martinezaccess.com keeps every existing route.
const SWARM_HOST = [{ type: "host" as const, value: "(?:www\\.)?joinswarm\\.ai" }];
const SITE_HOST = [{ type: "host" as const, value: "(?:www\\.)?martinezaccess\\.com" }];

const nextConfig: NextConfig = {
  // The Swarm 404 route reads the built page; keep it in that route's server bundle.
  outputFileTracingIncludes: { "/swarm/page-not-found": ["./public/swarm-site/404.html"] },
  async headers() {
    return [
      // The hub's coin logos (public/swarm/coins/<version>/<NAME>.webp): a file never changes under its version (the
      // refresh script writes a new version instead), so browsers and the CDN keep it a year. Next serves public files
      // with max-age=0 otherwise. Never on martinezaccess.com, which redirects these paths to joinswarm.ai.
      {
        source: "/swarm/coins/:v/:file",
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
      { source: "/swarm/hub", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // Nor do the hub's data routes (subnet history and logos), which only the hub's own page asks for.
      { source: "/swarm/api/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // Nor the hub's coin logo files (public/swarm/coins, scripts/refresh-coin-logos.mjs).
      { source: "/swarm/coins/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // Nor the BTCC ad bubble's logo files (public/swarm/ads, lib/hub/charts/bubbleAd.ts).
      { source: "/swarm/ads/:path*", has: SITE_HOST, destination: "https://www.joinswarm.ai/", permanent: false },
      // On joinswarm.ai the hub lives at /, the pitch at /join, the legal pages at /terms, /privacy and /refunds, and the
      // checkout's return page at /welcome.
      { source: "/swarm", has: SWARM_HOST, destination: "/", permanent: true },
      { source: "/index.html", has: SWARM_HOST, destination: "/", permanent: true },
      { source: "/swarm-site/index.html", has: SWARM_HOST, destination: "/join", permanent: true },
      { source: "/swarm/hub", has: SWARM_HOST, destination: "/", permanent: true },
      { source: "/swarm-site/:page(terms|privacy|refunds|welcome).html", has: SWARM_HOST, destination: "/:page", permanent: true },
      // joinswarm.ai/tao, a short link to the hub's Bittensor section (Dec 14, 2026): temporary, so the section can move
      // or get its own page later; the browser keeps the #bittensor fragment from the Location header
      { source: "/tao", has: SWARM_HOST, destination: "/#bittensor", permanent: false },
    ];
  },
  async rewrites() {
    return {
      // beforeFiles so these override the martinezaccess.com files at the same paths.
      beforeFiles: [
        { source: "/", has: SWARM_HOST, destination: "/swarm/hub" },
        { source: "/join", has: SWARM_HOST, destination: "/swarm-site/index.html" },
        { source: "/:page(terms|privacy|refunds|welcome)", has: SWARM_HOST, destination: "/swarm-site/:page.html" },
        { source: "/robots.txt", has: SWARM_HOST, destination: "/swarm/robots.txt" },
        { source: "/sitemap.xml", has: SWARM_HOST, destination: "/swarm/sitemap.xml" },
        { source: "/favicon.ico", has: SWARM_HOST, destination: "/brand/swarm/icons/favicon.ico" },
        // Apple Pay for Whop's embedded checkout: Whop's domain association file (scripts/build-swarm-site.mjs), served
        // only on joinswarm.ai, with a 200 and no redirect, as Apple requires.
        {
          source: "/.well-known/apple-developer-merchantid-domain-association",
          has: SWARM_HOST,
          destination: "/swarm-site/apple-developer-merchantid-domain-association",
        },
        // The built 404 page is a public file too: answer its own URL with a real 404, not a 200 copy of the page.
        { source: "/swarm-site/404.html", has: SWARM_HOST, destination: "/swarm/page-not-found" },
        // Keep last. Every other joinswarm.ai path gets the Swarm 404 page with a real 404 status (not a redirect
        // home, which Google treats as a soft 404), so martinezaccess.com pages and files never render under the
        // Swarm domain. beforeFiles rewrites keep matching after a hit, so the destinations above are excluded too.
        {
          source:
            "/:path((?!_next/|_vercel/|brand/|swarm-site/|swarm/|swarm-analytics\\.js$|join$|terms$|privacy$|refunds$|welcome$|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|\\.well-known/apple-developer-merchantid-domain-association$).+)",
          has: SWARM_HOST,
          destination: "/swarm/page-not-found",
        },
      ],
      afterFiles: [
        { source: "/tier-list", destination: "/tier-list-assets/index.html" },
        // Preview deployments show the Swarm pitch at /swarm and the hub at /swarm/hub (the two production hosts redirect both).
        { source: "/swarm", destination: "/swarm-site/index.html" },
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
    ],
  },
};

export default nextConfig;

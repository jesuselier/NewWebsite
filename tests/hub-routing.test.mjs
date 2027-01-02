import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import config from "../next.config.ts";

const SWARM = [{ type: "host", value: "(?:www\\.)?joinswarm\\.ai" }];
const SITE = [{ type: "host", value: "(?:www\\.)?martinezaccess\\.com" }];
const isSwarm = (r) => JSON.stringify(r.has) === JSON.stringify(SWARM);
const isSite = (r) => JSON.stringify(r.has) === JSON.stringify(SITE);
const redirects = await config.redirects();
const rewrites = await config.rewrites();

test("joinswarm.ai: / is the front page, /bittensor the free price page, /hub the hub, the legal pages from their files, /welcome its own page", () => {
  const before = rewrites.beforeFiles;
  assert.deepEqual(before.find((r) => r.source === "/" && isSwarm(r)), { source: "/", has: SWARM, destination: "/swarm/front" });
  assert.deepEqual(before.find((r) => r.source === "/bittensor" && isSwarm(r)), { source: "/bittensor", has: SWARM, destination: "/swarm/price" });
  // everyone's /hub is its locked door; proxy.ts shows a member the hub (tests/member.test.mjs)
  assert.deepEqual(before.find((r) => r.source === "/hub" && isSwarm(r)), { source: "/hub", has: SWARM, destination: "/swarm/hub" });
  assert.deepEqual(before.find((r) => r.source === "/:page(terms|privacy|refunds)"), {
    source: "/:page(terms|privacy|refunds)", has: SWARM, destination: "/swarm-site/:page.html",
  });
  assert.deepEqual(before.filter((r) => r.source.includes("welcome") && r.source !== before.at(-1).source).map((r) => r.destination), ["/swarm/:page"]);
  // every beforeFiles rule is for the Swarm host only, so none can touch the main site
  for (const r of before) assert.ok(isSwarm(r), r.source);
});

test("joinswarm.ai/join is gone: its address leads to the front page, with the affiliate's code (Jan 1, 2027)", () => {
  // Jesus: "I actually don't like the /join page at all. I think the main page joinswarm.ai is fine"
  const find = (source) => redirects.filter(isSwarm).find((r) => r.source === source);
  // no query of its own in the destination: Next then passes the one that came (?a=name), and temporary, so no browser keeps it for good
  assert.deepEqual(find("/join"), { source: "/join", has: SWARM, destination: "/", permanent: false });
  assert.deepEqual(redirects.filter((r) => /^\/join\b/.test(r.source)), [find("/join")]);
  assert.ok(!rewrites.beforeFiles.some((r) => r.source === "/join"));
  for (const f of ["public/swarm-site/index.html", "public/swarm-site/checkout.js"]) assert.ok(!existsSync(new URL(`../${f}`, import.meta.url)), f);
  // nothing of ours links it any more
  const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  for (const f of ["app/(funnel)/page.tsx", "app/(swarm)/swarm/affiliate/_views/Affiliate.tsx", "lib/hub/links.ts", "lib/swarm-pages.json"]) assert.doesNotMatch(src(f), /joinswarm\.ai\/join"|\}\/join`|"\/join"/, f);
  // /join#checkout keeps its hash on the way: not taken for one of the hub's panels
  assert.match(src("app/(swarm)/swarm/front/_components/OldAnchors.tsx"), /const PITCH = \/\^\(\?:checkout\|join\|/);
});

test("joinswarm.ai redirects: one public URL for the hub", () => {
  const swarm = redirects.filter(isSwarm);
  const find = (source) => swarm.find((r) => r.source === source);
  assert.deepEqual(find("/swarm/hub"), { source: "/swarm/hub", has: SWARM, destination: "/hub", permanent: false });
  assert.deepEqual(find("/swarm-site/index.html"), { source: "/swarm-site/index.html", has: SWARM, destination: "/", permanent: false });
  assert.deepEqual(find("/swarm"), { source: "/swarm", has: SWARM, destination: "/", permanent: true });
  assert.deepEqual(find("/index.html"), { source: "/index.html", has: SWARM, destination: "/", permanent: true });
  assert.deepEqual(find("/swarm-site/:page(terms|privacy|refunds|welcome).html"), {
    source: "/swarm-site/:page(terms|privacy|refunds|welcome).html", has: SWARM, destination: "/:page", permanent: true,
  });
});

test("joinswarm.ai/tao (Dec 14, 2026): a temporary redirect to TAO's price, at /bittensor since Dec 30, 2026, on joinswarm.ai only", () => {
  const find = (source) => redirects.filter(isSwarm).find((r) => r.source === source);
  assert.deepEqual(find("/tao"), { source: "/tao", has: SWARM, destination: "/bittensor", permanent: false });
  // the one /tao rule there is: martinezaccess.com's /tao answers as before (no rule; its own 404)
  assert.deepEqual(redirects.filter((r) => /^\/tao\b/i.test(r.source)), [find("/tao")]);
  // redirects run before the rewrites, so the Swarm 404 catch-all (which "tao" alone would reach) never sees it
  const inner = rewrites.beforeFiles.at(-1).source.match(/^\/:path\((.*)\)$/)[1];
  assert.ok(new RegExp(`^${inner}$`).test("tao"));
});

test("a link to the hub's Bittensor section (/hub#bittensor) lands with the Bittensor section's top at its scroll margin, once, before the reader moves (B2 review)", () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const land = read("app/(swarm)/swarm/hub/_components/HashLanding.tsx");
  assert.match(land, /^"use client";/);
  // only an anchor inside one of the page's sections, at once, never animated
  assert.match(land, /if \(!el \|\| !el\.closest\("\.main \.sec"\)\) return;/);
  assert.match(land, /el\.scrollIntoView\(\{ behavior: "instant", block: "start" \}\)/);
  // never after the reader scrolls, clicks or presses a key, nor after the page's first 5 seconds
  assert.match(land, /const events = \["wheel", "touchstart", "keydown", "mousedown"\] as const;/);
  assert.match(land, /if \(touched \|\| performance\.now\(\) > LAND_MS\) return;/);
  assert.match(land, /^export const LAND_MS = 5_000;$/m);
  assert.match(land, /\n  return null;\n\}\n$/);
  const bt = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  assert.match(bt, /^import HashLanding from "\.\/HashLanding";$/m);
  assert.match(bt, /^ {8}<HashLanding btc=\{taoBtc !== null\} \/>$/m);
});

test("no page at an address: a real 404 with the subnet search and the main pages, on joinswarm.ai and for a subnet that is not there", () => {
  const src = (f) => readFileSync(new URL(`../app/(swarm)/swarm/${f}`, import.meta.url), "utf8");
  assert.match(src("page-not-found/page.tsx"), /export const dynamic = "force-static";[\s\S]*\n  notFound\(\);\n/);
  const page = src("not-found.tsx");
  assert.match(page, /<h1>Page not found<\/h1>/);
  assert.match(page, /<Finder base=\{links\.subnets\} label="Find a subnet" className="lo-find">/);
  for (const k of ["terminal", "price", "subnets", "burns", "gamma", "venice", "portfolio", "hub", "trending", "whales"]) assert.ok(page.includes(`links.${k}]`), k);
  assert.match(src("subnets/[slug]/page.tsx"), /if \(!view\) notFound\(\);/);
  // Next draws it in the browser alone, where the layout's scripts do not run: a member is still shown the members' pages
  assert.match(page, /<Lost title=\{TITLE\} cookie=\{SHOWN_COOKIE\} \/>/);
});

test("the Swarm 404 catch-all admits the hub, the legal pages and their files, and nothing new", () => {
  const rule = rewrites.beforeFiles.at(-1);
  assert.equal(rule.destination, "/swarm/page-not-found");
  const inner = rule.source.match(/^\/:path\((.*)\)$/)[1];
  const re = new RegExp(`^${inner}$`);
  for (const ok of ["hub", "whales", "terminal", "trending", "portfolio", "crypto", "affiliate", "burns", "gamma", "venice", "tierlist", "subnets", "subnets/scores", "subnets/64-chutes", "subnets/7", "subnets/135-a--b", "swarm/hub", "swarm/burns", "swarm/gamma", "swarm/venice", "swarm-site/terms.html", "_next/static/x.js", "_vercel/insights/view", "brand/swarm/logo/a.svg", "swarm-analytics.js", "terms", "welcome", "favicon.ico", "sitemap.xml", ".well-known/apple-developer-merchantid-domain-association"]) {
    assert.ok(!re.test(ok), `${ok} must not be sent to the 404 page`);
  }
  for (const bad of ["hub/x", "hubs", "whale", "whales/x", "terminals", "terminal/x", "trend", "trending/x", "portfolios", "portfolio/x", "cryptos", "crypto/x", "affiliates", "affiliate/x", "price", "m", "m/x/hub", "member", "join", "join/x", "joinx", "burns/x", "burnsx", "burn", "gamma/x", "gammax", "gam", "venice/x", "venices", "venic", "smart/x", "smarts", "tierlist/x", "tierlists", "subnet", "subnets/", "subnets/0", "subnets/score", "subnets/scoresx", "subnets/chutes", "subnets/64-chutes/x", "subnets/64chutes", "subnets/64-Chutes", "subnets/123456", "tier-list", "dashboard", "latest", "about", "index.html.bak", "welcome/x", "welcomes", "checkout", ".well-known/security.txt", ".well-known/apple-developer-merchantid-domain-association.txt", ".well-known/apple-developer-merchantid-domain-association/x", "x/.well-known/apple-developer-merchantid-domain-association"]) {
    assert.ok(re.test(bad), `${bad} must get the Swarm 404 page`);
  }
});

test("joinswarm.ai serves Whop's Apple Pay domain file at Apple's path, and only there", () => {
  const FILE = "apple-developer-merchantid-domain-association";
  const SHA = "5d3b5ecee0a3778d40f056bf81bb80dbd36f47e83435a5b41b963f5d414def4c";
  const rules = [...rewrites.beforeFiles, ...rewrites.afterFiles, ...rewrites.fallback].filter((r) => r.source.startsWith("/.well-known") || r.destination.includes(FILE));
  assert.deepEqual(rules, [{ source: `/.well-known/${FILE}`, has: SWARM, destination: `/swarm-site/${FILE}` }]);
  // before the 404 catch-all, which must stay last
  const i = rewrites.beforeFiles.indexOf(rules[0]);
  assert.ok(i > -1 && i < rewrites.beforeFiles.length - 1);
  // no redirect may touch it (Apple: "Domains can't be behind a proxy or redirect")
  assert.deepEqual(redirects.filter((r) => r.source.includes("well-known")), []);
  // the source and the built copy are Whop's file, byte for byte
  for (const f of [`design-lab/landing/swarm-site/${FILE}`, `public/swarm-site/${FILE}`]) {
    const bytes = readFileSync(new URL(`../${f}`, import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), SHA, f);
  }
  const build = readFileSync(new URL("../scripts/build-swarm-site.mjs", import.meta.url), "utf8");
  assert.ok(build.includes(`const APPLE_PAY_SHA256 = "${SHA}";`));
});

test("previews: the front page is at /swarm (and the hub is its own page at /swarm/hub)", () => {
  assert.deepEqual(rewrites.afterFiles, [
    // the tier list's old address sends people to joinswarm.ai/tierlist (Dec 24, 2026)
    { source: "/tier-list", destination: "/tier-list-moved.html" },
    { source: "/swarm", destination: "/swarm/front" },
  ]);
  assert.deepEqual(rewrites.fallback, []);
});

test("martinezaccess.com: every rule is today's, plus only the /swarm/hub, /swarm/burns, /swarm/gamma, /swarm/venice, /swarm/smart, tier list, subnets, /swarm/api, /swarm/coins and /swarm/past redirects", () => {
  assert.deepEqual(redirects.filter(isSite), [
    { source: "/swarm", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/swarm-site/:path*", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/swarm/hub", has: SITE, destination: "https://www.joinswarm.ai/hub", permanent: false },
    // the front page is joinswarm.ai/ itself (Dec 30, 2026), and the free price page /bittensor
    { source: "/swarm/front", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/swarm/price", has: SITE, destination: "https://www.joinswarm.ai/bittensor", permanent: false },
    // the burns page (Dec 17, 2026) is joinswarm.ai's only
    { source: "/swarm/burns", has: SITE, destination: "https://www.joinswarm.ai/burns", permanent: false },
    // and the gamma page (Dec 21, 2026)
    { source: "/swarm/gamma", has: SITE, destination: "https://www.joinswarm.ai/gamma", permanent: false },
    // and the Venice page (Dec 28, 2026)
    { source: "/swarm/venice", has: SITE, destination: "https://www.joinswarm.ai/venice", permanent: false },
    // and the quiz's old address, to the front page (Dec 30, 2026)
    { source: "/swarm/smart", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    // and the tier list, page and files (Dec 24, 2026)
    { source: "/swarm/tierlist", has: SITE, destination: "https://www.joinswarm.ai/tierlist", permanent: false },
    { source: "/swarm/tier-list/:path*", has: SITE, destination: "https://www.joinswarm.ai/tierlist", permanent: false },
    // and the subnet pages, the list and each one (Dec 26, 2026)
    { source: "/swarm/subnets/:path*", has: SITE, destination: "https://www.joinswarm.ai/subnets/:path*", permanent: false },
    // and whale watch and the terminal (Dec 28, 2026)
    { source: "/swarm/:page(whales|terminal|trending|portfolio|crypto|affiliate|welcome)", has: SITE, destination: "https://www.joinswarm.ai/:page", permanent: false },
    { source: "/swarm/api/:path((?!hub/(?:news|whales)/tick$).*)", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    // the perps' logo files (Dec 16, 2026) are the hub's, never the main site's
    { source: "/swarm/coins/:path*", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    // and the older prices the Terminal's charts go back to (Dec 29, 2026)
    { source: "/swarm/past/:path*", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/swarm/half/:path*", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/swarm/pnl/:path*", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
  ]);
  // no redirect or rewrite without a host condition other than the two afterFiles rules above
  assert.deepEqual(redirects.filter((r) => !r.has), []);
  assert.deepEqual(redirects.filter((r) => !isSite(r) && !isSwarm(r)), []);
  assert.deepEqual(config.images, {
    // the teams' pictures on X (Dec 29, 2026), those and nothing else of that host
    remotePatterns: [...["i", "i1", "i2", "i3", "i4"].map((h) => ({ protocol: "https", hostname: `${h}.ytimg.com` })), { protocol: "https", hostname: "pbs.twimg.com", pathname: "/profile_images/**", search: "" }],
  });
  assert.deepEqual(Object.keys(config).sort(), ["headers", "images", "outputFileTracingIncludes", "redirects", "rewrites"]);
  // the days of notes and the whales' books that came with the site go with the one route that reads each
  assert.deepEqual(config.outputFileTracingIncludes, { "/swarm/api/hub/deeds/*": ["./data/deeds/*"], "/swarm/api/hub/minutes/*": ["./data/minutes/*"], "/swarm/api/hub/whales/books": ["./data/books/*"] });
});

test("headers: the perps' logo files and the charts' older prices a year in every cache, never on martinezaccess.com", async () => {
  // a file's name carries its version folder (scripts/refresh-coin-logos.mjs never rewrites a file under the same
  // version), so it may be cached for good; on martinezaccess.com the path is a redirect (above), and a headers rule
  // would apply to the redirect too, hence the host condition
  assert.deepEqual(await config.headers(), ["/swarm/coins/:v/:file", "/swarm/past/:v/:file", "/swarm/half/:v/:file", "/swarm/pnl/:v/:file"].map((source) => ({
    source,
    missing: SITE,
    headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
  })));
});

test("joinswarm.ai/burns (Dec 17, 2026): the burns page, one public URL, on joinswarm.ai only", () => {
  const before = rewrites.beforeFiles;
  const rule = before.find((r) => r.source === "/burns");
  assert.deepEqual(rule, { source: "/burns", has: SWARM, destination: "/swarm/burns" });
  // before the 404 catch-all, which stays last
  assert.ok(before.indexOf(rule) < before.length - 1);
  const find = (source) => redirects.filter(isSwarm).find((r) => r.source === source);
  assert.deepEqual(find("/swarm/burns"), { source: "/swarm/burns", has: SWARM, destination: "/burns", permanent: true });
  // martinezaccess.com: no /burns rule (its own 404 as before), and /swarm/burns goes to joinswarm.ai's page
  assert.deepEqual(redirects.filter((r) => /burns/.test(r.source) && isSite(r)), [
    { source: "/swarm/burns", has: SITE, destination: "https://www.joinswarm.ai/burns", permanent: false },
  ]);
  assert.deepEqual([...redirects, ...before, ...rewrites.afterFiles].filter((r) => r.source === "/burns" && !isSwarm(r)), []);
  // the days route stays at its own path on both hosts' rules: that rule covers it on martinezaccess.com
  assert.ok(redirects.some((r) => isSite(r) && r.source === "/swarm/api/:path((?!hub/(?:news|whales)/tick$).*)"));
});

for (const [path, what] of [["gamma", "the gamma page"], ["venice", "the Venice page"], ["tierlist", "the tier list"]]) test(`joinswarm.ai/${path} (Dec 21, 24 and 28, 2026): ${what}, one public URL, on joinswarm.ai only`, () => {
  const before = rewrites.beforeFiles;
  const rule = before.find((r) => r.source === `/${path}`);
  assert.deepEqual(rule, { source: `/${path}`, has: SWARM, destination: `/swarm/${path}` });
  assert.ok(before.indexOf(rule) < before.length - 1, "before the 404 catch-all");
  assert.deepEqual(redirects.filter((r) => r.source.includes(path)), [
    { source: `/swarm/${path}`, has: SITE, destination: `https://www.joinswarm.ai/${path}`, permanent: false },
    { source: `/swarm/${path}`, has: SWARM, destination: `/${path}`, permanent: true },
  ]);
  assert.deepEqual([...redirects, ...before, ...rewrites.afterFiles].filter((r) => r.source === `/${path}` && !isSwarm(r)), []);
});

test("joinswarm.ai/smart, the quiz's old address (Jesus, Dec 30, 2026: \"Quiz is bloat imo. We should probably just take it off\"): to the front page on both hosts, never for good, and no page behind it", () => {
  assert.deepEqual(redirects.filter((r) => r.source.includes("smart")), [
    { source: "/swarm/smart", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/smart", has: SWARM, destination: "/", permanent: false },
    { source: "/swarm/smart", has: SWARM, destination: "/", permanent: false },
  ]);
  assert.deepEqual([...rewrites.beforeFiles, ...rewrites.afterFiles].filter((r) => r.source === "/smart" || r.destination.includes("smart")), []);
  for (const gone of ["app/(swarm)/swarm/smart", "app/(swarm)/swarm/api/smart"]) assert.ok(!existsSync(new URL(`../${gone}`, import.meta.url)), gone);
});

test("joinswarm.ai/subnets and one page a subnet (Dec 26, 2026): one public address each, on joinswarm.ai only", () => {
  const before = rewrites.beforeFiles;
  assert.deepEqual(before.filter((r) => r.source.startsWith("/subnets")), [
    { source: "/subnets", has: SWARM, destination: "/swarm/subnets" },
    { source: "/subnets/:slug(scores|[1-9][0-9]{0,4}(?:-[a-z0-9-]*)?)", has: SWARM, destination: "/swarm/subnets/:slug" },
  ]);
  assert.deepEqual(redirects.filter((r) => r.source.includes("subnets")), [
    { source: "/swarm/subnets/:path*", has: SITE, destination: "https://www.joinswarm.ai/subnets/:path*", permanent: false },
    { source: "/swarm/subnets/:path*", has: SWARM, destination: "/subnets/:path*", permanent: true },
  ]);
});

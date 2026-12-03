import test from "node:test";
import assert from "node:assert/strict";
import config from "../next.config.ts";

const SWARM = [{ type: "host", value: "(?:www\\.)?joinswarm\\.ai" }];
const SITE = [{ type: "host", value: "(?:www\\.)?martinezaccess\\.com" }];
const isSwarm = (r) => JSON.stringify(r.has) === JSON.stringify(SWARM);
const isSite = (r) => JSON.stringify(r.has) === JSON.stringify(SITE);
const redirects = await config.redirects();
const rewrites = await config.rewrites();

test("joinswarm.ai: / is the hub, /join the pitch, the legal pages and /welcome from their files", () => {
  const before = rewrites.beforeFiles;
  assert.deepEqual(before.find((r) => r.source === "/" && isSwarm(r)), { source: "/", has: SWARM, destination: "/swarm/hub" });
  assert.deepEqual(before.find((r) => r.source === "/join" && isSwarm(r)), { source: "/join", has: SWARM, destination: "/swarm-site/index.html" });
  assert.deepEqual(before.find((r) => r.source === "/:page(terms|privacy|refunds|welcome)"), {
    source: "/:page(terms|privacy|refunds|welcome)", has: SWARM, destination: "/swarm-site/:page.html",
  });
  // every beforeFiles rule is for the Swarm host only, so none can touch the main site
  for (const r of before) assert.ok(isSwarm(r), r.source);
});

test("joinswarm.ai redirects: one public URL for the hub and one for the pitch", () => {
  const swarm = redirects.filter(isSwarm);
  const find = (source) => swarm.find((r) => r.source === source);
  assert.deepEqual(find("/swarm/hub"), { source: "/swarm/hub", has: SWARM, destination: "/", permanent: true });
  assert.deepEqual(find("/swarm-site/index.html"), { source: "/swarm-site/index.html", has: SWARM, destination: "/join", permanent: true });
  assert.deepEqual(find("/swarm"), { source: "/swarm", has: SWARM, destination: "/", permanent: true });
  assert.deepEqual(find("/index.html"), { source: "/index.html", has: SWARM, destination: "/", permanent: true });
  assert.deepEqual(find("/swarm-site/:page(terms|privacy|refunds|welcome).html"), {
    source: "/swarm-site/:page(terms|privacy|refunds|welcome).html", has: SWARM, destination: "/:page", permanent: true,
  });
});

test("the Swarm 404 catch-all admits the hub, the pitch and their files, and nothing new", () => {
  const rule = rewrites.beforeFiles.at(-1);
  assert.equal(rule.destination, "/swarm/page-not-found");
  const inner = rule.source.match(/^\/:path\((.*)\)$/)[1];
  const re = new RegExp(`^${inner}$`);
  for (const ok of ["join", "swarm/hub", "swarm-site/index.html", "_next/static/x.js", "_vercel/insights/view", "brand/swarm/logo/a.svg", "swarm-analytics.js", "terms", "welcome", "favicon.ico", "sitemap.xml"]) {
    assert.ok(!re.test(ok), `${ok} must not be sent to the 404 page`);
  }
  for (const bad of ["hub", "join/x", "joinx", "dashboard", "latest", "about", "index.html.bak", "welcome/x", "welcomes", "checkout"]) {
    assert.ok(re.test(bad), `${bad} must get the Swarm 404 page`);
  }
});

test("previews: the pitch stays at /swarm (and the hub is its own page at /swarm/hub)", () => {
  assert.deepEqual(rewrites.afterFiles, [
    { source: "/tier-list", destination: "/tier-list-assets/index.html" },
    { source: "/swarm", destination: "/swarm-site/index.html" },
  ]);
  assert.deepEqual(rewrites.fallback, []);
});

test("martinezaccess.com: every rule is today's, plus only the /swarm/hub redirect", () => {
  assert.deepEqual(redirects.filter(isSite), [
    { source: "/swarm", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/swarm-site/:path*", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
    { source: "/swarm/hub", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false },
  ]);
  // no redirect or rewrite without a host condition other than the two afterFiles rules above
  assert.deepEqual(redirects.filter((r) => !r.has), []);
  assert.deepEqual(redirects.filter((r) => !isSite(r) && !isSwarm(r)), []);
  assert.deepEqual(config.images, {
    remotePatterns: ["i", "i1", "i2", "i3", "i4"].map((h) => ({ protocol: "https", hostname: `${h}.ytimg.com` })),
  });
  assert.deepEqual(config.outputFileTracingIncludes, { "/swarm/page-not-found": ["./public/swarm-site/404.html"] });
  assert.equal(config.headers, undefined);
  assert.deepEqual(Object.keys(config).sort(), ["images", "outputFileTracingIncludes", "redirects", "rewrites"]);
});

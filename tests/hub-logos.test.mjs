// Real logos (Dec 16, 2026): the subnet logo route's new checks (the website icon, the backing, SVG density and the
// DOCTYPE and link handling, the 4 MB cap, the cache headers and the ?v= version), the perps' logo files written once
// by scripts/refresh-coin-logos.mjs (manifest, files, hosts), and the bubbles' logo layouts. No test here reaches the
// network.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { PassThrough } from "node:stream";
import { gunzipSync } from "node:zlib";
import {
  DARK_BACKING,
  DIM_MAX,
  ICON_TRIES,
  LIFT_TO,
  LIGHT_DISC,
  PLATFORM_HOSTS,
  applyLift,
  iconLinks,
  iconSiteOk,
  logoBacking,
  logoContrast,
  logoLift,
  logoType,
  pageHead,
  sniffImage,
  svgClean,
  svgDensity,
  svgSafe,
  svgSize,
} from "../lib/hub/bittensorIdentity.ts";
import { LOGO_MAX_BYTES, PAGE_MAX_BYTES, logoImage, readBody } from "../lib/hub/bittensorLogo.ts";
import { logoOf, logoSrc, logoVersion } from "../lib/hub/bittensorScreener.ts";
import { KEPT_LOGOS } from "../lib/hub/subnetLogos.ts";
import { CG_LOGOS, COIN_LOGOS, COIN_LOGO_DIR } from "../lib/hub/coinLogos.ts";
import { AD_LOGO_DIR } from "../lib/hub/charts/bubbleAd.ts";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";
import { LOGO_MIN, bubbleLines, chordAt, coinMark, innerRadius, logoAlone, logoTarget } from "../lib/hub/charts/bubbles.ts";
import { MARKET_STEPS, SUBNET_STEPS, labelWidth } from "../lib/hub/charts/heatmap.ts";
import { logoAnswer, missing, noLogo } from "../app/(swarm)/swarm/api/hub/logo-response.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const enc = (s) => new TextEncoder().encode(s);
const BASE_URL = "https://desearch.ai/";
const sharp = (await import("sharp")).default;

// ---------- SVG: the DOCTYPE, links, size and density

test("SVG: the plain SVG 1.1 DOCTYPE is dropped; any other, or one with an internal subset, is refused", () => {
  const dt = '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">';
  const svg = `<?xml version="1.0"?>\n${dt}\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>`;
  assert.equal(sniffImage(enc(svg)), "image/svg+xml", "an XML line and the DOCTYPE may come first");
  assert.equal(logoType("image/svg+xml", enc(svg)), "image/svg+xml");
  const clean = svgClean(svg);
  assert.ok(clean && !/DOCTYPE/i.test(clean), "the rasteriser never sees a DTD");
  assert.equal(svgClean(`<!DOCTYPE svg [<!ENTITY x "y">]><svg>&x;</svg>`), null, "an entity");
  assert.equal(svgClean(`<!DOCTYPE svg [ ]><svg/>`), null, "an internal subset");
  assert.equal(svgClean(`<!DOCTYPE svg SYSTEM "https://x.example/evil.dtd"><svg/>`), null, "any other DOCTYPE");
  assert.equal(svgClean(`${dt}${dt.replace("svg11", "svg11-x")}<svg/>`), null, "a second, different one");
  assert.equal(sniffImage(enc(`<!DOCTYPE svg [<!ENTITY x "y">]><svg/>`)), null, "a DOCTYPE with a subset does not even read as SVG");
  assert.equal(svgSafe(svg), true);
});

test("SVG: a link becomes a group (a raster has no links); every other reference must stay inside the file", () => {
  // Hyperliquid's MOVE icon wraps its paths in <a xlink:href="100">
  const move = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="100"><path d="M0 0h1v1z"/></a><A HREF="https://x.example/">x</A ></svg>';
  const out = svgClean(move);
  assert.ok(out, "accepted");
  assert.ok(!/<a\b|<\/a\s*>|href/i.test(out), out);
  assert.equal((out.match(/<g>/g) || []).length, 2);
  assert.equal((out.match(/<\/g>/g) || []).length, 2);
  assert.equal(svgClean('<svg><image href="https://x.example/a.png"/></svg>'), null);
  assert.equal(svgClean('<svg><use xlink:href="other.svg#a"/></svg>'), null);
  assert.equal(svgClean('<svg><style>@import url(#a);</style></svg>'), null);
  assert.ok(svgClean('<svg><use href="#a"/><image href="data:image/png;base64,AA"/><rect fill="url(#g)"/></svg>'));
});

test("SVG: rasterised at about 256 px on its long side whatever its own size (BTC's 4,091 unit viewBox)", async () => {
  assert.deepEqual(svgSize('<svg width="10" height="20">'), [10, 20]);
  assert.deepEqual(svgSize('<svg width="10px" height="20px" viewBox="0 0 1 1">'), [10, 20]);
  assert.deepEqual(svgSize('<svg width="100%" viewBox="0 0 4091 4091">'), [4091, 4091]);
  assert.deepEqual(svgSize('<svg viewBox="-5,-5,300,150">'), [300, 150]);
  assert.deepEqual(svgSize("<svg>"), [300, 150]);
  assert.equal(svgDensity('<svg viewBox="0 0 256 100">'), 72);
  assert.equal(svgDensity('<svg viewBox="0 0 0.001 0.001">'), 2400, "capped");
  assert.equal(svgDensity('<svg viewBox="0 0 1e9 1e9">'), 1, "floored");
  const big = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4091 4091"><circle cx="2045" cy="2045" r="2045" fill="#F7931A"/></svg>';
  const px = (4091 * svgDensity(big)) / 72;
  assert.ok(px > 250 && px < 262 && px * px < 25_000_000, `${px} px`);
  const out = await logoImage(enc(big), "image/svg+xml");
  const meta = await sharp(out.body).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ["webp", 96, 96]);
  // the DOCTYPE'd and linked SVGs rasterise too
  const blur = `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="32" height="32"><a xlink:href="1"><rect width="32" height="32" fill="#FF6B00"/></a></svg>`;
  assert.equal((await logoImage(enc(blur), "image/svg+xml")).type, "image/webp");
});

// ---------- every scan of an owner's bytes is linear (review, Dec 16, 2026)

/** `unit` repeated to `size` characters. */
const fill = (unit, size) => unit.repeat(Math.ceil(size / unit.length)).slice(0, size);

test("scans: a 512 KB page head and a 4 MB SVG of adversarial text are read in linear time (no regex backtracking)", () => {
  // "<link\b[^>]*>" took 18 s on 512 KB of "<link "; "<a\b[^>]*>" and the url() pattern minutes on 4 MB: one
  // request could hold the function past its 15 s limit. Each unit below was quadratic or worse before.
  const head = ["<link ", "<link", "<link a=\"", "<link a='", "<link rel=icon href=", "<!--", "<script", "</script ", "&#1", "<body", "x"];
  const svg = ["<a ", "<a", "url(", "url( ", 'url("', "href=", 'href="', "<svg ", "<svg", "<!DOCTYPE svg PUBLIC ", ' viewBox="0 0 ', "x"];
  const timed = (what, f) => {
    const t0 = performance.now();
    f();
    const ms = performance.now() - t0;
    assert.ok(ms < 1500, `${what}: ${ms.toFixed(0)} ms`);
    return ms;
  };
  for (const u of head) {
    const h = fill(u, PAGE_MAX_BYTES);
    timed(`iconLinks ${JSON.stringify(u)}`, () => iconLinks(`<head>${h}`, BASE_URL));
    timed(`pageHead ${JSON.stringify(u)}`, () => pageHead(h));
  }
  for (const u of svg) {
    const t = fill(u, LOGO_MAX_BYTES);
    timed(`svgClean ${JSON.stringify(u)}`, () => svgClean(`<svg>${t}`));
    timed(`svgSize ${JSON.stringify(u)}`, () => svgSize(`<svg ${t}`));
    timed(`svgDensity ${JSON.stringify(u)}`, () => svgDensity(t));
  }
  // and the answers stay right: an unclosed url( that leads outside the file is refused, a bare <link> yields none
  assert.equal(svgClean('<svg><rect fill="url(https://x.example/a.svg#b'), null);
  assert.equal(svgClean('<svg><rect fill="url(  data:image/png;base64,AA)"/></svg>') !== null, true);
  assert.equal(svgClean("<svg><rect fill=\"url( ' #g' )\"/></svg>") !== null, true);
  assert.deepEqual(iconLinks(`<head>${fill("<link ", 4096)}`, BASE_URL), ["https://desearch.ai/apple-touch-icon.png"]);
});

// ---------- the backing

/** A w x w RGBA image: each pixel from f(x, y) as [r, g, b, a]. */
function img(w, f) {
  const px = new Uint8Array(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) px.set(f(x, y), (y * w + x) * 4);
  return px;
}
const disc = (w, r, rgba, out = [0, 0, 0, 0]) => img(w, (x, y) => ((x - (w - 1) / 2) ** 2 + (y - (w - 1) / 2) ** 2 <= r * r ? rgba : out));

test("backing: a light mark on transparency gets the dark square; dark marks, opaque tiles and full colour discs the light disc", () => {
  assert.equal(LIGHT_DISC, "#EEEBE4");
  assert.equal(DARK_BACKING, "#232327");
  const W = 48;
  // a white mark covering a fifth of the circle (SN27, SN30, SN34, SN77, SN88; HYPE, S, XPL and the like)
  assert.equal(logoBacking(disc(W, 10, [255, 255, 255, 255]), W, W), "dark");
  assert.equal(logoBacking(disc(W, 10, [230, 232, 236, 255]), W, W), "dark", "near white");
  // a black mark on transparency, an opaque white tile, a coloured disc filling the square, a mid grey mark
  assert.equal(logoBacking(disc(W, 10, [0, 0, 0, 255]), W, W), "light");
  assert.equal(logoBacking(img(W, () => [255, 255, 255, 255]), W, W), "light", "an opaque white tile is its own backing");
  assert.equal(logoBacking(disc(W, 24, [247, 147, 26, 255]), W, W), "light", "a full colour disc");
  assert.equal(logoBacking(disc(W, 10, [120, 120, 120, 255]), W, W), "light");
  // a white mark that fills most of the circle is already a tile (coverage 0.75 and up)
  assert.equal(logoBacking(disc(W, 23, [255, 255, 255, 255]), W, W), "light");
  const c = logoContrast(img(W, () => [0, 0, 0, 0]), W, W);
  assert.deepEqual(c, { coverage: 0, onLight: 0, onDark: 0 });
});

test("backing: logoImage bakes the dark square into a light logo's WebP and leaves a dark logo transparent", async () => {
  const W = 64;
  const raw = (px) => sharp(Buffer.from(px), { raw: { width: W, height: W, channels: 4 } }).png().toBuffer();
  const light = await logoImage(new Uint8Array(await raw(disc(W, 12, [255, 255, 255, 255]))), "image/png");
  assert.equal(light.backing, "dark");
  const lp = await sharp(light.body).ensureAlpha().raw().toBuffer();
  // the dark square, within the lossy WebP's rounding
  const corner = [...lp.subarray(0, 4)];
  assert.equal(corner[3], 255, "opaque");
  [0x23, 0x23, 0x27].forEach((v, i) => assert.ok(Math.abs(corner[i] - v) <= 3, `the corner is the dark square: ${corner}`));
  const dark = await logoImage(new Uint8Array(await raw(disc(W, 12, [10, 10, 10, 255]))), "image/png");
  assert.equal(dark.backing, "light");
  const dp = await sharp(dark.body).ensureAlpha().raw().toBuffer();
  assert.equal(dp[3], 0, "the corner stays transparent (the light disc shows through)");
});

test("lift: a dark mark on black (FARTCOIN, GOAT) has its levels lifted; colour, light and transparent marks keep theirs", async () => {
  assert.equal(DIM_MAX, 128);
  assert.equal(LIFT_TO, 224);
  const W = 48;
  // dark grey outlines on an opaque black disc, the square's corners transparent (Hyperliquid's FARTCOIN)
  const fart = img(W, (x, y) => {
    const d = (x - (W - 1) / 2) ** 2 + (y - (W - 1) / 2) ** 2;
    if (d > 24 * 24) return [0, 0, 0, 0];
    return (y === 24 || y === 20) && x % 2 === 0 ? [80, 80, 80, 255] : y === 22 && x % 4 === 0 ? [155, 155, 155, 255] : [20, 20, 20, 255];
  });
  const l = logoLift(fart, W, W);
  assert.ok(l && l.lo === 20 && l.k > 2 && l.k <= 4, JSON.stringify(l));
  // a detail thinner than 1% still keeps black black (the stretch is capped)
  const thin = logoLift(img(W, (x, y) => (y === 24 && x === 24 ? [90, 90, 90, 255] : [20, 20, 20, 255])), W, W);
  assert.ok(thin && thin.lo === 20 && thin.k <= 4, JSON.stringify(thin));
  // not dim: a saturated blue mark on black (SN31, SN10: never re-tinted), a white tile, a dark mark on transparency
  // (the light disc shows through it), a light mark, a black disc with a white mark (INIT)
  assert.equal(logoLift(disc(W, 24, [40, 40, 255, 255], [0, 0, 0, 255]), W, W), null, "blue");
  assert.equal(logoLift(img(W, () => [255, 255, 255, 255]), W, W), null, "white");
  assert.equal(logoLift(disc(W, 10, [0, 0, 0, 255]), W, W), null, "dark on transparency");
  assert.equal(logoLift(disc(W, 10, [255, 255, 255, 255]), W, W), null, "light");
  assert.equal(logoLift(disc(W, 6, [255, 255, 255, 255], [0, 0, 0, 255]), W, W), null, "white on black");
  // applied: black stays black, the grey becomes light, alpha untouched
  const px = Uint8Array.from(fart);
  applyLift(px, l);
  const at = (x, y) => [...px.subarray((y * W + x) * 4, (y * W + x) * 4 + 4)];
  assert.deepEqual(at(24, 40), [20, 20, 20, 255], "the black");
  assert.ok(at(24, 24)[0] >= 200 && at(24, 22)[0] === 255, `the outlines ${at(24, 24)} ${at(24, 22)}`);
  assert.deepEqual(at(0, 0), [0, 0, 0, 0], "the transparent corner");
  // logoImage applies it and says so; the backing stays light (the mark is opaque)
  const goat = disc(96, 48, [0, 0, 0, 255]).map((v, i) => (i % 4 !== 3 && Math.floor(i / 4 / 96) % 8 === 0 && v === 0 ? 90 : v));
  const raw = await sharp(Buffer.from(goat), { raw: { width: 96, height: 96, channels: 4 } }).png().toBuffer();
  const out = await logoImage(new Uint8Array(raw), "image/png");
  assert.equal(out.lifted, true);
  assert.equal(out.backing, "light");
  const op = await sharp(out.body).ensureAlpha().raw().toBuffer();
  assert.ok(op[(8 * 96 + 48) * 4] >= 200, `a grey stripe, lifted: ${op[(8 * 96 + 48) * 4]}`);
  const plain = await logoImage(new Uint8Array(await sharp(Buffer.from(disc(W, 10, [0, 0, 0, 255])), { raw: { width: W, height: W, channels: 4 } }).png().toBuffer()), "image/png");
  assert.equal(plain.lifted, false);
});

// ---------- the website icon

const BASE = "https://desearch.ai/";

test("website icon: the head's apple-touch-icon first, then the largest, at most two; .ico, data:, mask and http refused", () => {
  const html = `<!doctype html><html><head>
    <link rel="icon" href="/favicon.ico">
    <link rel="icon" type="image/x-icon" href="/fav.png">
    <link rel="shortcut icon" href="data:image/png;base64,AAAA">
    <link rel="mask-icon" href="/mask.svg" color="#000">
    <link rel="icon" sizes="32x32" href="/icon-32.png">
    <link rel="icon" sizes="192x192" href="icon-192.png">
    <link rel="apple-touch-icon" sizes="180x180" href="https://cdn.desearch.ai/apple.png?a=1&amp;b=2">
    <link rel="icon" href="http://desearch.ai/insecure.png">
    <link rel="icon" href="https://10.0.0.1/ip.png">
  </head><body><link rel="apple-touch-icon" href="/in-body.png"></body></html>`;
  assert.equal(ICON_TRIES, 2);
  assert.deepEqual(iconLinks(html, BASE), ["https://cdn.desearch.ai/apple.png?a=1&b=2", "https://desearch.ai/icon-192.png"]);
  // an SVG icon counts as 512 px; the page's own URL is the base (a page that redirected within its site)
  assert.deepEqual(iconLinks('<link rel=icon sizes=64x64 href=a.png><link rel="icon" href="/mark.svg">', "https://www.desearch.ai/app/"), [
    "https://www.desearch.ai/mark.svg",
    "https://www.desearch.ai/app/a.png",
  ]);
  // only the head: comments, scripts and the body are never read
  const hidden = '<head><!-- <link rel="icon" href="/c.png"> --><script>"<link rel=icon href=/s.png>"</script></head><link rel="icon" href="/b.png">';
  assert.equal(pageHead(hidden).includes("/c.png") || pageHead(hidden).includes("/s.png") || pageHead(hidden).includes("/b.png"), false);
  assert.deepEqual(iconLinks(hidden, BASE), ["https://desearch.ai/apple-touch-icon.png"], "none named: the site's apple-touch-icon.png");
  assert.deepEqual(iconLinks("", "https://desearch.ai/x/y"), ["https://desearch.ai/apple-touch-icon.png"]);
});

test("website icon: only the site's own page, never a platform's (SN72's website redirects to GitHub)", () => {
  assert.ok(iconSiteOk("https://desearch.ai/", "https://www.desearch.ai/"));
  assert.ok(iconSiteOk("https://desearch.ai/", "https://app.desearch.ai/home"));
  assert.equal(iconSiteOk("https://coldev.io/", "https://github.com/coldev-io/"), false);
  assert.equal(iconSiteOk("https://desearch.ai/", "https://other.ai/"), false);
  assert.equal(iconSiteOk("https://user.github.io/", "https://user.github.io/"), false);
  assert.equal(iconSiteOk("https://linktr.ee/x", "https://linktr.ee/x"), false);
  assert.equal(iconSiteOk("not a url", BASE), false);
  for (const h of ["github.com", "x.com", "discord.gg", "t.me", "huggingface.co"]) assert.ok(PLATFORM_HOSTS.includes(h), h);
});

test("website icon: shared hosts and other platforms give no icon; a country's second label is part of the site", () => {
  for (const [site, final] of [
    ["https://mysubnet.vercel.app/", "https://other-team.vercel.app/"],
    ["https://mysubnet.vercel.app/", "https://mysubnet.vercel.app/"],
    ["https://x.pages.dev/", "https://x.pages.dev/"],
    ["https://x.netlify.app/", "https://x.netlify.app/"],
    ["https://x.webflow.io/", "https://x.webflow.io/"],
    ["https://bittensor.com/", "https://bittensor.com/"],
    ["https://docs.x.gitbook.io/", "https://docs.x.gitbook.io/"],
    ["https://instagram.com/x", "https://www.instagram.com/x"],
    ["https://foo.co.uk/", "https://evil.co.uk/"],
    ["https://foo.com.au/", "https://bar.com.au/"],
  ]) assert.equal(iconSiteOk(site, final), false, `${site} -> ${final}`);
  assert.ok(iconSiteOk("https://foo.co.uk/", "https://www.foo.co.uk/home"), "one site under co.uk");
  assert.ok(iconSiteOk("https://app.foo.co/", "https://foo.co/"), ".co is a TLD, not a second label");
  // a .ico link is skipped by its path even without a type, an ICO by type at any path
  assert.deepEqual(iconLinks('<head><link rel="icon" href="/favicon.ICO?v=2"><link rel=icon type="image/vnd.microsoft.icon" href="/f.png">', BASE_URL), [
    "https://desearch.ai/apple-touch-icon.png",
  ]);
});

test("website icon and logo fetch: the guards stay in the code (each one, removed, passed the suite before)", () => {
  const src = read("lib/hub/bittensorLogo.ts");
  const fn = (name) => {
    const at = src.indexOf(`function ${name}(`);
    assert.ok(at >= 0, name);
    return src.slice(at, src.indexOf("\n}\n", at));
  };
  // every connection: the public-only DNS lookup, the shared budget, no redirects followed by Node
  const once = fn("getOnce");
  assert.match(once, /lookup: publicOnlyLookup as never/);
  assert.match(once, /\bsignal,/);
  assert.match(once, /want === "page" && mediaType\(type\) !== "text\/html"/, "a page must be text/html");
  // each redirect's target is checked again before it is fetched
  assert.match(fn("getChecked"), /next = safeHttpsUrl\(target\);/);
  // the website: its page on the site itself, and every icon fetched under the same budget
  const site = fn("siteIcon");
  assert.match(site, /if \(!iconSiteOk\(site, site\)\)/);
  assert.match(site, /if \(!iconSiteOk\(site, page\.url\)\)/, "a page that moved to another site gives no icon");
  assert.match(site, /getChecked\(site, signal, "page"\)/);
  assert.match(site, /fetchLogo\(url, signal\)/);
  assert.match(site, /iconLinks\(html, page\.url\)\.slice\(0, ICON_TRIES\)/);
  // the route gives the whole chain one budget
  const route = read("lib/hub/sources-logo.ts");
  assert.match(route, /const signal = AbortSignal\.timeout\(LOGO_BUDGET_MS\);/);
  assert.match(route, /fetchLogo\(logo, signal\)/);
  assert.match(route, /siteIcon\(web, signal, px \?\? LOGO_PX\)/);
});

// ---------- the caps

/** A response body made of `total` bytes in 64 KB chunks (the last smaller), or of the given strings. */
function body(parts) {
  const s = new PassThrough();
  queueMicrotask(() => {
    for (const p of parts) s.write(typeof p === "string" ? Buffer.from(p, "latin1") : p);
    s.end();
  });
  return s;
}
const chunks = (total) => {
  const out = [];
  for (let left = total; left > 0; left -= 65536) out.push(Buffer.alloc(Math.min(65536, left), 7));
  return out;
};

test("caps: an image of 3 MB is read whole, one of 4.1 MB is refused as it arrives", async () => {
  assert.equal(LOGO_MAX_BYTES, 4 * 1024 * 1024);
  assert.equal((await readBody(body(chunks(3 * 1024 * 1024)), "image")).length, 3 * 1024 * 1024);
  assert.equal((await readBody(body(chunks(LOGO_MAX_BYTES)), "image")).length, LOGO_MAX_BYTES, "exactly 4 MB is fine");
  const s = body(chunks(4.1 * 1024 * 1024));
  await assert.rejects(readBody(s, "image"), /larger than 4 MB/);
  assert.ok(s.destroyed, "the connection is closed");
});

test("caps: a page is read only to its </head> (even split across chunks) and never past 512 KB", async () => {
  const head = "<html><head><link rel=icon href=/a.png></he";
  const got = new TextDecoder().decode(await readBody(body([head, "ad><body>", "x".repeat(100_000)]), "page"));
  assert.ok(got.startsWith(head) && got.length < head.length + 20, `${got.length} bytes`);
  const long = await readBody(body(chunks(PAGE_MAX_BYTES * 2)), "page");
  assert.equal(long.length, PAGE_MAX_BYTES);
});

// ---------- the route's answers and the version

test("route answers: a logo a day in the browser and at the CDN; no logo and 404 an hour at the CDN, 10 minutes in the browser", async () => {
  const ok = logoAnswer({ type: "image/webp", b64: Buffer.from("RIFF0000WEBP").toString("base64") });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800");
  assert.equal(ok.headers.get("content-type"), "image/webp");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  const none = noLogo();
  assert.equal(none.status, 200);
  assert.equal(none.headers.get("x-logo"), "none");
  assert.equal(none.headers.get("cache-control"), "public, max-age=600, s-maxage=3600");
  const gone = missing();
  assert.equal(gone.status, 404);
  assert.equal(gone.headers.get("cache-control"), "public, max-age=600, s-maxage=3600");
  assert.equal(logoAnswer({ type: "text/html", b64: "AAAA" }).headers.get("x-logo"), "none");
});

test("?v=: the page's logo URL carries a version of the on-chain URL; the route never reads it", () => {
  assert.equal(logoVersion("https://lium.io/web-app-manifest-512x512.png"), logoVersion("https://lium.io/web-app-manifest-512x512.png"));
  assert.notEqual(logoVersion("https://lium.io/a.png"), logoVersion("https://lium.io/b.png"));
  assert.match(logoVersion(""), /^[0-9a-f]{8}$/);
  assert.equal(logoSrc(64, "0a1b2c3d"), "/swarm/api/hub/logo/64?v=0a1b2c3d");
  const hm = read("app/(swarm)/swarm/hub/_components/charts/Heatmap.tsx");
  assert.match(hm, /src: it\.logo \? logoSrc\(it\.netuid, it\.logo\) : null/);
  assert.match(read("app/(swarm)/swarm/hub/_components/ScreenerLogo.tsx"), /src=\{logoSrc\(netuid, logo\)\}/);
  assert.equal(logoSrc(64, "0a1b2c3d", true), "/swarm/api/hub/logo/64/big?v=0a1b2c3d");
  const route = ["logo/[netuid]/route.ts", "logo/[netuid]/big/route.ts", "serve-logo.ts"].map((f) => read(`app/(swarm)/swarm/api/hub/${f}`)).join("\n");
  assert.ok(!/request\.url|searchParams|nextUrl/.test(route.replace(/\/\/[^\n]*/g, "")));
  assert.match(read("lib/hub/sources-logo.ts"), /\["hub-bt-logo-v2"\],\s*\{ revalidate: 86400,/);
  // the screener's logo field is the version or null, never a URL (no subnet host reaches the page)
  assert.match(read("lib/hub/bittensorScreener.ts"), /logo: logoOf\(r\.netuid, id\)/);
  assert.equal(logoOf(64, { logo: "https://a.example/x.png", web: "https://b.example/" }), logoVersion("https://a.example/x.png"));
  assert.equal(logoOf(64, { web: "https://b.example/" }), logoVersion("https://b.example/"));
  assert.equal(logoOf(16, undefined), null, "one with no logo anywhere");
});

test("kept logos: our own WebP for each, tied to the block its subnet registered at and to its team's links", async () => {
  const kept = JSON.parse(read("lib/hub/subnetLogos.json"));
  assert.deepEqual(Object.keys(kept).map(Number), [...KEPT_LOGOS.keys()]);
  assert.ok(KEPT_LOGOS.size > 130 && KEPT_LOGOS.has(4) && KEPT_LOGOS.has(51) && KEPT_LOGOS.has(64), "Targon, Lium, Chutes and nearly every other");
  for (const [n, [reg, version, px, b64]] of Object.entries(kept)) {
    const m = await sharp(Buffer.from(b64, "base64")).metadata();
    assert.ok(px === 96 || px === 192, `SN${n}`);
    assert.deepEqual([m.format, m.width, m.height], ["webp", px, px], `SN${n}`);
    assert.ok(Number.isInteger(reg) && reg >= 0 && b64.length < 40_000, `SN${n}`);
    assert.match(version, /^[0-9a-f]{8}$/);
    assert.match(logoOf(Number(n), undefined), /^[0-9a-f]{8}$/);
  }
  // Targon's is the one its team has on the chain
  assert.equal(kept["4"][1], logoVersion("https://www.manifold.inc/favicon.svg"));
  const src = read("lib/hub/sources-logo.ts");
  assert.match(src, /r\.registeredAt === reg/, "a number handed to a new subnet does not keep the old one's logo");
  assert.match(src, /if \(copy\?\.now && copy\.px >= \(px \?\? LOGO_PX\)\) return ours;/, "a copy made from the links the chain has now needs no fetch");
  assert.match(src, /catch \(error\) \{\s*if \(ours\) return ours;/);
  // the pictures stay on the server
  for (const f of ["lib/hub/bittensorScreener.ts", "lib/hub/subnetLogos.ts"]) assert.doesNotMatch(read(f), /subnetLogos\.json"/);
});

// ---------- the perps' logo files

const FILES_DIR = new URL("public/swarm/coins/", root);

test("coin logos: the manifest names exactly the files, each a 96 x 96 WebP of at most 12 KB, under one version", async () => {
  assert.match(COIN_LOGO_DIR, /^\/swarm\/coins\/v\d+$/);
  // the coins' version folders (v<N>, the only ones scripts/refresh-coin-logos.mjs writes or removes): only the current
  // one ships. Beside them, the BTCC ad bubble's logo folder (lib/hub/charts/bubbleAd.ts, Dec 17, 2026), and nothing else
  const entries = readdirSync(FILES_DIR);
  assert.deepEqual(entries.filter((d) => /^v\d+$/.test(d)), [COIN_LOGO_DIR.split("/").pop()], "only the current version's folder ships");
  assert.deepEqual(entries.filter((d) => !/^v\d+$/.test(d)), [AD_LOGO_DIR.split("/").pop()]);
  const dir = new URL(`public${COIN_LOGO_DIR}/`, root);
  const files = readdirSync(dir).sort();
  // the perps' files and, since Dec 17, 2026, CoinGecko's coins of their own (cg-<id>); a coin that is a perp's asset
  // shares the perp's file
  const named = new Set([...COIN_LOGOS, ...CG_LOGOS.values()]);
  assert.deepEqual(files, [...named].map((n) => `${n}.webp`).sort());
  assert.ok(COIN_LOGOS.size >= 170, `${COIN_LOGOS.size} logos`);
  assert.ok(CG_LOGOS.size >= 100, `${CG_LOGOS.size} CoinGecko coins`);
  for (const [id, file] of CG_LOGOS) {
    // CoinGecko's ids as lib/hub/coingecko.ts reads them (CG_ID: lower case letters, digits, hyphens and underscores)
    assert.match(id, /^[a-z0-9][a-z0-9_-]{0,99}$/, id);
    assert.ok(COIN_LOGOS.has(file) || file === `cg-${id}`, `${id}: ${file}`);
  }
  let total = 0;
  for (const f of files) {
    const buf = readFileSync(new URL(f, dir));
    total += buf.length;
    assert.ok(buf.length <= 12 * 1024, `${f}: ${buf.length} B`);
    assert.equal(buf.subarray(8, 12).toString("latin1"), "WEBP", f);
    const meta = await sharp(buf).metadata();
    assert.deepEqual([meta.width, meta.height], [96, 96], f);
  }
  assert.ok(total < 600_000, `${total} B in all`);
});

test("coin logos: none reads as an empty dark disc (FARTCOIN and GOAT were lifted by logoImage)", async () => {
  const dir = new URL(`public${COIN_LOGO_DIR}/`, root);
  for (const f of readdirSync(dir)) {
    const { data, info } = await sharp(readFileSync(new URL(f, dir))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(logoLift(new Uint8Array(data.buffer, data.byteOffset, data.length), info.width, info.height), null, f);
  }
});

test("coin logos: every name is a Hyperliquid perp name; every perp the hub showed on Dec 14 has one but PEOPLE", () => {
  const PERP_NAME = /^(?=.*[A-Z0-9])[A-Za-z0-9]{1,20}$/;
  assert.match(read("lib/hub/hyperliquid.ts"), /const PERP_NAME = \/\^\(\?=\.\*\[A-Z0-9\]\)\[A-Za-z0-9\]\{1,20\}\$\/;/);
  for (const n of COIN_LOGOS) assert.match(n, PERP_NAME);
  const raw = JSON.parse(gunzipSync(readFileSync(new URL("tests/fixtures/hub/hl-meta-ctxs-2026-12-14.json.gz", root))).toString("utf8"));
  const coins = marketCoins(parseMarks(raw).coins).map((c) => c.coin);
  assert.deepEqual(coins.filter((c) => !COIN_LOGOS.has(c)), ["PEOPLE"], "Hyperliquid's app has no PEOPLE icon");
  assert.deepEqual([...COIN_LOGOS].filter((n) => !coins.includes(n)), [], "no file for a perp the hub does not list");
});

test("coin logos: the script reads only Hyperliquid's API and app and CoinGecko's images, never at build time; nothing else names the image hosts", () => {
  const script = read("scripts/refresh-coin-logos.mjs");
  const hosts = new Set([...script.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase()));
  assert.deepEqual([...hosts].sort(), ["api.hyperliquid.xyz", "app.hyperliquid.xyz", "coin-images.coingecko.com"]);
  // CoinGecko's list is lib/hub/coingecko.ts's one URL (the guard test pins its host there)
  assert.ok(script.includes('import { CG_MARKETS_URL, parseMarkets, realCoins } from "../lib/hub/coingecko.ts";'));
  assert.ok(!/http:\/\//.test(script), "https only");
  const pkg = JSON.parse(read("package.json"));
  assert.ok(!JSON.stringify(pkg.scripts).includes("refresh-coin-logos"), "not a build step");
  // the app host is the script's alone: the page never loads an icon from Hyperliquid
  const scan = (dir) =>
    readdirSync(new URL(dir, root), { recursive: true })
      .map((f) => `${dir}${f}`)
      .filter((f) => /\.(?:ts|tsx|mjs|js|css)$/.test(f) && statSync(new URL(f, root)).isFile());
  for (const f of [...scan("app/"), ...scan("lib/"), "next.config.ts"]) {
    assert.ok(!read(f).includes("app.hyperliquid.xyz"), f);
    // (lib/coin-logos.ts is martinezaccess.com's, outside the hub, and stays as it is)
    if (f !== "lib/coin-logos.ts") assert.ok(!/coin-images\.coingecko|assets\.coingecko/.test(read(f)), f);
  }
  // the manifest is data the script wrote, and only the Bubbles chunk reads it
  assert.match(read("lib/hub/coinLogos.ts"), /^\/\/ Written by scripts\/refresh-coin-logos\.mjs/);
  const users = [...scan("app/"), ...scan("lib/")].filter((f) => /coinLogos/.test(read(f)) && f !== "lib/hub/coinLogos.ts");
  assert.deepEqual(users, ["lib/hub/charts/bubbles.ts"]);
  assert.ok(existsSync(new URL("public/swarm/coins", root)));
});

test("coinMark: the file when there is one, the monogram letter after a k perp's k", () => {
  assert.deepEqual(coinMark("BTC"), { src: `${COIN_LOGO_DIR}/BTC.webp`, letter: "B" });
  assert.deepEqual(coinMark("PEOPLE"), { src: null, letter: "P" });
  assert.equal(coinMark("kPEPE").letter, "P");
  assert.equal(coinMark("kPEPE").src, COIN_LOGOS.has("kPEPE") ? `${COIN_LOGO_DIR}/kPEPE.webp` : null);
  assert.equal(coinMark("0G").letter, "0");
  assert.deepEqual(coinMark("NOPE123"), { src: null, letter: "N" });
});

// ---------- the bubbles' layouts

const TILE = (label, change, name) => ({ label, change, name });

test("bubbles with a logo: above the label on a big bubble (a third of its width), alone on a small one; never cut", () => {
  const steps = SUBNET_STEPS["1d"];
  let withText = 0;
  let alone = 0;
  // a line's ink (inkOf) inside the circle, as bubbles.ts draws it: baseline at top + 0.8 f
  const fitsInk = (ri, s, size, top) => labelWidth(s, size) <= Math.min(chordAt(ri, top + 0.05 * size), chordAt(ri, top + 0.85 * size)) + 1e-9;
  for (let r = 10; r <= 170; r += 0.5) {
    for (const t of [TILE("SN51", 0.0734, "lium.io"), TILE("FARTCOIN", -0.1123), TILE("BTC", 0.004)]) {
      const L = bubbleLines(t, r, t.name ? steps : MARKET_STEPS, "img");
      const ri = innerRadius(r);
      const id = `${t.label} r${r}`;
      assert.ok(L.logo > 0, `${id}: every size shows the logo`);
      if (L.label) {
        withText++;
        assert.ok(L.logo <= logoTarget(r) && L.logo >= LOGO_MIN, `${id}: logo ${L.logo}`);
        assert.ok(L.y.logo + L.logo <= L.y.label, `${id}: the logo is above the label`);
        assert.ok(L.change, `${id}: the change shows with the label`);
        assert.ok(L.f >= 10 && L.f <= 0.46 * r + 1e-9, `${id}: font ${L.f}`);
        assert.ok(fitsInk(ri, L.label, L.f, L.y.label) && fitsInk(ri, L.change, L.fc, L.y.change), id);
        if (L.name) assert.ok(labelWidth(L.name, L.fn) <= Math.min(chordAt(ri, L.y.name), chordAt(ri, L.y.name + L.fn)) + 1e-9, id);
        assert.ok(chordAt(ri, L.y.logo) >= L.logo && chordAt(ri, L.y.logo + L.logo) >= L.logo, `${id}: the logo inside the rim`);
        // centred, or raised at most 0.2 r to fit
        const mid = (L.y.logo + L.y.change + 0.85 * L.fc) / 2;
        assert.ok(mid <= 1e-9 && mid >= -0.2 * r - 1, `${id}: the stack's middle at ${mid}`);
      } else {
        alone++;
        assert.equal(L.logo, logoAlone(r), id);
        assert.ok(!L.change && !L.name, `${id}: alone`);
        assert.ok(L.logo / 2 <= ri, `${id}: inside the rim`);
        assert.equal(L.y.logo, -L.logo / 2, `${id}: centred`);
      }
    }
  }
  assert.ok(withText > 500 && alone > 30, `${withText} with text, ${alone} alone`);
  // the reference (banterbubbles.com, KCS): a big bubble's logo is about a third of its width
  const big = bubbleLines(TILE("KCS", 0.052), 90, MARKET_STEPS, "img");
  assert.equal(big.logo, 60);
  assert.ok(big.f >= 28, `label ${big.f}`);
  // the mid sizes that showed no logo on Dec 16 (SN51, SN28, SN107, SN9, SN74 at r 25 to 43) now do, with their text
  for (const r of [25, 30, 34, 38, 43]) {
    const L = bubbleLines(TILE("SN107", 0.0312, "Minos"), r, steps, "img");
    assert.ok(L.logo > 0 && L.label === "SN107" && L.change, `r ${r}`);
  }
});

test("bubbles with a logo keep the ticker and the change wherever the text alone would show them (but r 22 to 24)", () => {
  // review, Dec 16, 2026: the first logo layout showed the logo alone from r 32 down, dropping "ETH +1.8%" at r 22 to
  // 31 (14 of 60 desktop perps). Now the logo shrinks (to LOGO_MIN) and the stack may rise so the text fits: only the
  // smallest bubbles that hold text, r 22 up to 24, show the logo alone there (every bubble shows its logo).
  const names = [...COIN_LOGOS, ...Array.from({ length: 139 }, (_, i) => `SN${i + 1}`)];
  let held = 0;
  let lost = 0;
  for (const label of names) {
    for (const change of [0.018, -0.024, -0.148, 0.134, -0.474, 0.003, 0.25]) {
      const steps = label.startsWith("SN") ? SUBNET_STEPS["1d"] : MARKET_STEPS;
      for (let r = 12; r <= 90; r += 1) {
        const t = TILE(label, change);
        if (!bubbleLines(t, r, steps, "none").change) continue;
        const L = bubbleLines(t, r, steps, "img");
        if (L.label === label && L.change) held++;
        else {
          lost++;
          assert.ok(r < 24, `${label} ${change} r ${r}: text alone fits, so the logo must make room for it`);
        }
      }
    }
  }
  assert.ok(lost / (held + lost) < 0.01, `${lost} of ${held + lost}`);
  // the reviewer's examples
  for (const [label, change, r] of [["ETH", 0.018, 25], ["STRK", -0.024, 26], ["XMR", 0.019, 24], ["SN53", -0.048, 25], ["SN9", 0.048, 25]]) {
    const steps = label.startsWith("SN") ? SUBNET_STEPS["1d"] : MARKET_STEPS;
    const L = bubbleLines(TILE(label, change), r, steps, "img");
    assert.ok(L.logo > 0 && L.label === label && L.change, `${label} r ${r}`);
  }
});

test("bubbles: the monogram and text layouts are today's; a loading logo holds the image's layout (nothing moves when it comes)", () => {
  const steps = SUBNET_STEPS["1d"];
  for (let r = 10; r <= 120; r += 1) {
    const t = TILE("SN64", -0.021, "Chutes");
    assert.deepEqual(bubbleLines(t, r, steps, "mono"), bubbleLines(t, r, steps, true), `mono r ${r}`);
    assert.deepEqual(bubbleLines(t, r, steps, "none"), bubbleLines(t, r, steps, false), `none r ${r}`);
    assert.deepEqual(bubbleLines(t, r, steps, "wait"), bubbleLines(t, r, steps, "img"), `wait r ${r}`);
  }
  // with no mark at all a small bubble is text only, as before
  assert.equal(bubbleLines(TILE("BTC", 0.01), 24, MARKET_STEPS, "none").logo, 0);
});

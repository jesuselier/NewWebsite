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
  ICON_TRIES,
  LIGHT_DISC,
  PLATFORM_HOSTS,
  iconLinks,
  iconSiteOk,
  logoBacking,
  logoContrast,
  logoType,
  pageHead,
  sniffImage,
  svgClean,
  svgDensity,
  svgSafe,
  svgSize,
} from "../lib/hub/bittensorIdentity.ts";
import { LOGO_MAX_BYTES, PAGE_MAX_BYTES, logoImage, readBody } from "../lib/hub/bittensorLogo.ts";
import { logoSrc, logoVersion } from "../lib/hub/bittensorScreener.ts";
import { COIN_LOGOS, COIN_LOGO_DIR } from "../lib/hub/coinLogos.ts";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";
import { LOGO_MIN, bubbleLines, chordAt, coinMark, innerRadius, logoAlone, logoTarget } from "../lib/hub/charts/bubbles.ts";
import { MARKET_STEPS, SUBNET_STEPS, labelWidth } from "../lib/hub/charts/heatmap.ts";
import { logoAnswer, missing, noLogo } from "../app/(swarm)/swarm/api/hub/logo-response.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const enc = (s) => new TextEncoder().encode(s);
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

test("route answers: a logo a day in the browser and at the CDN; no logo and 404 an hour at the CDN only", async () => {
  const ok = logoAnswer({ type: "image/webp", b64: Buffer.from("RIFF0000WEBP").toString("base64") });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800");
  assert.equal(ok.headers.get("content-type"), "image/webp");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  const none = noLogo();
  assert.equal(none.status, 200);
  assert.equal(none.headers.get("x-logo"), "none");
  assert.equal(none.headers.get("cache-control"), "public, s-maxage=3600");
  const gone = missing();
  assert.equal(gone.status, 404);
  assert.equal(gone.headers.get("cache-control"), "public, s-maxage=3600");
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
  const route = read("app/(swarm)/swarm/api/hub/logo/[netuid]/route.ts");
  assert.ok(!/request\.url|searchParams|nextUrl/.test(route.replace(/\/\/[^\n]*/g, "")));
  assert.match(route, /\["hub-bt-logo-v2"\],\s*\{ revalidate: 86400,/);
  // the screener's logo field is the version or null, never a URL (no subnet host reaches the page)
  assert.match(read("lib/hub/bittensorScreener.ts"), /logo: id && \(id\.logo \|\| id\.web\) \? logoVersion\(\(id\.logo \|\| id\.web\) as string\) : null/);
});

// ---------- the perps' logo files

const FILES_DIR = new URL("public/swarm/coins/", root);

test("coin logos: the manifest names exactly the files, each a 96 x 96 WebP of at most 12 KB, under one version", async () => {
  assert.match(COIN_LOGO_DIR, /^\/swarm\/coins\/v\d+$/);
  const versions = readdirSync(FILES_DIR);
  assert.deepEqual(versions, [COIN_LOGO_DIR.split("/").pop()], "only the current version's folder ships");
  const dir = new URL(`public${COIN_LOGO_DIR}/`, root);
  const files = readdirSync(dir).sort();
  assert.deepEqual(files, [...COIN_LOGOS].map((n) => `${n}.webp`).sort());
  assert.ok(COIN_LOGOS.size >= 170, `${COIN_LOGOS.size} logos`);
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

test("coin logos: every name is a Hyperliquid perp name; every perp the hub showed on Dec 14 has one but PEOPLE", () => {
  const PERP_NAME = /^(?=.*[A-Z0-9])[A-Za-z0-9]{1,20}$/;
  assert.match(read("lib/hub/hyperliquid.ts"), /const PERP_NAME = \/\^\(\?=\.\*\[A-Z0-9\]\)\[A-Za-z0-9\]\{1,20\}\$\/;/);
  for (const n of COIN_LOGOS) assert.match(n, PERP_NAME);
  const raw = JSON.parse(gunzipSync(readFileSync(new URL("tests/fixtures/hub/hl-meta-ctxs-2026-12-14.json.gz", root))).toString("utf8"));
  const coins = marketCoins(parseMarks(raw).coins).map((c) => c.coin);
  assert.deepEqual(coins.filter((c) => !COIN_LOGOS.has(c)), ["PEOPLE"], "Hyperliquid's app has no PEOPLE icon");
  assert.deepEqual([...COIN_LOGOS].filter((n) => !coins.includes(n)), [], "no file for a perp the hub does not list");
});

test("coin logos: the script reads only Hyperliquid's API and app, never at build time; nothing else names the app host", () => {
  const script = read("scripts/refresh-coin-logos.mjs");
  const hosts = new Set([...script.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase()));
  assert.deepEqual([...hosts].sort(), ["api.hyperliquid.xyz", "app.hyperliquid.xyz"]);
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
        assert.ok(L.f >= 11 && L.f <= 0.46 * r + 1e-9, `${id}: font ${L.f}`);
        const fits = (s, size, top) => labelWidth(s, size) <= Math.min(chordAt(ri, top), chordAt(ri, top + size)) + 1e-9;
        assert.ok(fits(L.label, L.f, L.y.label) && fits(L.change, L.fc, L.y.change), id);
        if (L.name) assert.ok(fits(L.name, L.fn, L.y.name), id);
        assert.ok(chordAt(ri, L.y.logo) >= L.logo && chordAt(ri, L.y.logo + L.logo) >= L.logo, `${id}: the logo inside the rim`);
      } else {
        alone++;
        assert.equal(L.logo, logoAlone(r), id);
        assert.ok(!L.change && !L.name, `${id}: alone`);
        assert.ok(L.logo / 2 <= ri, `${id}: inside the rim`);
        assert.equal(L.y.logo, -L.logo / 2, `${id}: centred`);
      }
    }
  }
  assert.ok(withText > 400 && alone > 50, `${withText} with text, ${alone} alone`);
  // the reference (banterbubbles.com, KCS): a big bubble's logo is about a third of its width
  const big = bubbleLines(TILE("KCS", 0.052), 90, MARKET_STEPS, "img");
  assert.equal(big.logo, 60);
  assert.ok(big.f >= 28, `label ${big.f}`);
  // the mid sizes that showed no logo on Dec 16 (SN51, SN28, SN107, SN9, SN74 at r 30 to 43) now do
  for (const r of [30, 34, 38, 43]) assert.ok(bubbleLines(TILE("SN107", 0.0312, "Minos"), r, steps, "img").logo > 0, `r ${r}`);
});

test("bubbles: the monogram and text layouts are today's; a loading logo keeps its slot only when the text fits too", () => {
  const steps = SUBNET_STEPS["1d"];
  for (let r = 10; r <= 120; r += 1) {
    const t = TILE("SN64", -0.021, "Chutes");
    assert.deepEqual(bubbleLines(t, r, steps, "mono"), bubbleLines(t, r, steps, true), `mono r ${r}`);
    assert.deepEqual(bubbleLines(t, r, steps, "none"), bubbleLines(t, r, steps, false), `none r ${r}`);
    const img = bubbleLines(t, r, steps, "img");
    const wait = bubbleLines(t, r, steps, "wait");
    if (img.label) assert.deepEqual(wait, img, `wait r ${r}: the image's layout, its slot empty until it loads`);
    else assert.deepEqual(wait, bubbleLines(t, r, steps, "mono"), `wait r ${r}: the monogram's lines`);
  }
  // with no mark at all a small bubble is text only, as before
  assert.equal(bubbleLines(TILE("BTC", 0.01), 24, MARKET_STEPS, "none").logo, 0);
});

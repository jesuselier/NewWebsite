// Subnet screener, hub v3: identities (logo URL, website, GitHub) and the logo route's guards
// (lib/hub/bittensorIdentity.ts checks, lib/hub/bittensorLogo.ts fetch and image). Fixture: six SubnetIdentitiesV3
// entries read on Dec 3, 2026, as the reader decodes them (byte fields). No test here reaches the network: every URL
// that would is refused before a connection.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  buildIdentities,
  githubUrl,
  isIpHost,
  isPublicAddress,
  logoType,
  mediaType,
  safeHttpsUrl,
  sniffImage,
  svgSafe,
} from "../lib/hub/bittensorIdentity.ts";
import { LOGO_BUDGET_MS, LOGO_MAX_BYTES, LOGO_PX, LOGO_REDIRECTS, PAGE_MAX_BYTES, fetchLogo, logoImage, publicOnlyLookup, siteIcon } from "../lib/hub/bittensorLogo.ts";

const fx = JSON.parse(readFileSync(new URL("./fixtures/hub/bt-identities-2026-12-03.json", import.meta.url), "utf8"));
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("identities: the chain's logo, website and GitHub, kept only when https (a bare host read as https)", () => {
  const ids = buildIdentities(fx.raw);
  assert.deepEqual(ids["51"], { logo: "https://lium.io/web-app-manifest-512x512.png", web: "https://lium.io/", gh: "https://github.com/Datura-ai/lium-io" });
  assert.deepEqual(ids["4"], { logo: "https://www.manifold.inc/favicon.svg", web: "https://targon.com/", gh: "https://github.com/manifold-inc/targon" });
  // "www.yanez.ai" and "ByteLeap.ai" on chain: bare hosts, read as https
  assert.equal(ids["54"].web, "https://www.yanez.ai/");
  assert.equal(ids["128"].web, "https://byteleap.ai/");
  // "http://hotfloat.io" and "http://tag101.ai": not https, no link (and no logo on chain)
  assert.deepEqual(ids["29"], { gh: "https://github.com/coldint/hotfloat" });
  assert.deepEqual(ids["101"], { gh: "https://github.com/tag101-ai/tag101" });
  // root is never listed
  assert.deepEqual(buildIdentities([{ netuid: 0, fields: fx.raw[0].fields }]), {});
});

test("identity URLs: https on the default port, a named host, no credentials, at most 512 characters", () => {
  assert.equal(safeHttpsUrl("https://lium.io"), "https://lium.io/");
  assert.equal(safeHttpsUrl("lium.io"), null, "a bare host only where asked for");
  assert.equal(safeHttpsUrl("lium.io/app", true), "https://lium.io/app");
  for (const bad of [
    "http://lium.io",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "https://user:pw@lium.io/",
    "https://lium.io:8443/",
    "https://127.0.0.1/logo.png",
    "https://2130706433/logo.png",
    "https://0x7f.1/logo.png",
    "https://[::1]/logo.png",
    "https://localhost/logo.png",
    "https://intranet/logo.png",
    "https://metadata.google.internal./x",
    "https://lium.io/a b",
    `https://lium.io/${"a".repeat(600)}`,
  ]) {
    assert.equal(safeHttpsUrl(bad, true), null, bad);
  }
  assert.ok(isIpHost("[::1]") && isIpHost("10.0.0.1") && !isIpHost("lium.io"));
  assert.equal(githubUrl("Datura-ai/lium-io"), "https://github.com/Datura-ai/lium-io");
  assert.equal(githubUrl("https://gitlab.com/a/b"), null);
  assert.equal(githubUrl("https://github.com.evil.io/a"), null);
});

test("logo fetch: every address a host resolves to must be public (IPv4, IPv6 and IPv4 inside IPv6)", () => {
  for (const a of ["1.1.1.1", "104.21.32.1", "2606:4700::6810:84e5", "2a00:1450:4001:82a::200e", "::ffff:8.8.8.8"]) assert.ok(isPublicAddress(a), a);
  for (const a of [
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "224.0.0.1", "255.255.255.255", "192.0.2.10", "198.18.0.1", "203.0.113.5",
    "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:169.254.169.254", "::127.0.0.1", "64:ff9b::10.0.0.1",
    "2002:c0a8:0101::1", "fc00::1", "fd12:3456::1", "fe80::1%eth0", "fec0::1", "ff02::1", "2001:db8::1", "100::1",
    "not an address", "1.2.3", "1.2.3.256",
  ]) {
    assert.equal(isPublicAddress(a), false, a);
  }
});

test("logo fetch: a host that resolves to loopback fails at the connection's own lookup", async () => {
  const err = await new Promise((resolve) => publicOnlyLookup("localhost", { all: true }, (e) => resolve(e)));
  assert.ok(err && err.code === "ENOTPUBLIC", String(err));
  // URLs the checks refuse never open a connection
  for (const url of ["http://lium.io/logo.png", "https://127.0.0.1/logo.png", "https://[::1]/x.png", "file:///etc/passwd"]) {
    await assert.rejects(fetchLogo(url), /not an allowed https URL/, url);
  }
  // the website icon goes through the same checks: an http site, an IP host or a platform's page opens nothing
  for (const site of ["http://tag101.ai/", "https://127.0.0.1/", "https://github.com/coldev-io/"]) {
    await assert.rejects(siteIcon(site), /not an allowed https URL|a platform's page/, site);
  }
  // Dec 16, 2026: one 12 s budget for the chain (the route runs at most 15 s), images up to 4 MB, a page's first
  // 512 KB, 96 px out
  assert.deepEqual([LOGO_BUDGET_MS, LOGO_MAX_BYTES, PAGE_MAX_BYTES, LOGO_REDIRECTS, LOGO_PX], [12_000, 4_194_304, 524_288, 3, 96]);
});

const PNG_1x1 = Uint8Array.from(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64"),
);

test("logo types: the bytes decide, the header must name an image; SVG only when it says so and refers to nothing outside", () => {
  assert.equal(sniffImage(PNG_1x1), "image/png");
  assert.equal(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(sniffImage(new TextEncoder().encode("GIF89a......")), "image/gif");
  assert.equal(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
  assert.equal(sniffImage(new TextEncoder().encode('﻿<?xml version="1.0"?>\n<!-- logo --><svg xmlns="http://www.w3.org/2000/svg"/>')), "image/svg+xml");
  assert.equal(sniffImage(new TextEncoder().encode("<html><svg></svg></html>")), null);
  assert.equal(mediaType("Image/PNG; charset=binary"), "image/png");
  assert.equal(logoType("image/png", PNG_1x1), "image/png");
  assert.equal(logoType("application/octet-stream", PNG_1x1), "image/png");
  assert.equal(logoType(null, PNG_1x1), "image/png");
  // a raster file under another raster header is what its bytes are (SN3 and SN68 serve JPEG as image/png)
  assert.equal(logoType("image/png", Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46])), "image/jpeg");
  assert.equal(logoType("image/svg+xml", PNG_1x1), null, "a raster file must be served as a raster image");
  assert.equal(logoType("image/png", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), null, "an SVG under a raster header");
  assert.equal(logoType("text/html", PNG_1x1), null);
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
  assert.equal(logoType("image/svg+xml", svg), "image/svg+xml");
  assert.equal(logoType("application/octet-stream", svg), null, "an SVG must say it is one");
  assert.equal(logoType("text/html", new TextEncoder().encode("<html>")), null);
  assert.ok(svgSafe('<svg><use href="#a"/><image href="data:image/png;base64,AA"/><rect style="fill:url(#g)"/></svg>'));
  assert.equal(svgSafe('<svg><image href="https://evil.example/x.png"/></svg>'), false);
  assert.equal(svgSafe('<svg><image xlink:href="file:///etc/passwd"/></svg>'), false);
  assert.equal(svgSafe('<svg><rect style="fill:url(http://10.0.0.1/a)"/></svg>'), false);
  assert.equal(svgSafe("<svg><style>@import 'https://x.example/a.css';</style></svg>"), false);
  assert.equal(svgSafe('<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>'), false);
});

test("logo image: a 96 x 96 WebP from a PNG; an SVG that refers outside itself is refused", async () => {
  const out = await logoImage(PNG_1x1, "image/png");
  assert.equal(out.type, "image/webp");
  assert.equal(new TextDecoder().decode(out.body.subarray(8, 12)), "WEBP");
  const sharp = (await import("sharp")).default;
  const meta = await sharp(out.body).metadata();
  assert.deepEqual([meta.width, meta.height], [96, 96]);
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#5FA2EA"/></svg>');
  assert.equal((await logoImage(svg, "image/svg+xml")).type, "image/webp");
  await assert.rejects(logoImage(new TextEncoder().encode('<svg><image href="https://x.example/a.png"/></svg>'), "image/svg+xml"), /outside itself/);
});

test("logo route: our own path, only this netuid's on-chain URL, the agreed headers, a 1 px image when the logo fails", () => {
  // the answers live in logo-response.ts; the crypto heatmap's coin logo route is gone (Hyperliquid names, no logos)
  const shared = read("app/(swarm)/swarm/api/hub/logo-response.ts");
  assert.ok(!existsSync(new URL("../app/(swarm)/swarm/api/hub/coin-logo", import.meta.url)), "no coin logo route");
  const serve = read("app/(swarm)/swarm/api/hub/serve-logo.ts");
  assert.match(serve, /from "\.\/logo-response";/);
  for (const r of ["logo/[netuid]", "logo/[netuid]/big"]) {
    const route = read(`app/(swarm)/swarm/api/hub/${r}/route.ts`) + serve;
    assert.match(route, /import \{ serveLogo \} from "[./]+\/serve-logo";/, r);
    for (const m of route.matchAll(/catch \(error\) \{[\s\S]*?return (\w+)\(\);/g)) assert.equal(m[1], "noLogo", r);
    assert.ok(!/request\.url|searchParams/.test(route), `${r}: no URL is taken from the request`);
  }
  const src = read("app/(swarm)/swarm/api/hub/logo/[netuid]/route.ts") + serve + shared;
  assert.match(src, /"Cache-Control": FOUND/);
  assert.match(src, /const FOUND = "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800";/);
  assert.match(src, /const MISSING = "public, max-age=600, s-maxage=3600";/);
  assert.match(src, /"X-Content-Type-Options": "nosniff"/);
  assert.match(src, /"Content-Security-Policy": "default-src 'none'; sandbox"/);
  assert.match(src, /\^\[1-9\]\\d\{0,4\}\$/, "the netuid is validated");
  assert.ok(!/request\.url|searchParams/.test(src), "no URL is taken from the request");
  assert.match(src, /status: 404/, "a netuid that is not one");
  // a logo that cannot be fetched or read is a cached 1 x 1 PNG, not a 404 (no failed request in the visitor's console)
  assert.match(src, /function noLogo\(\)[\s\S]*status: 200[\s\S]*"X-Logo": "none"/);
  for (const m of src.matchAll(/catch \(error\) \{[\s\S]*?return (\w+)\(\);/g)) assert.equal(m[1], "noLogo");
  const img = read("app/(swarm)/swarm/hub/_components/ScreenerLogo.tsx");
  // the page's URL carries the logo's version (?v=), which the route never reads (a new logo on chain is a new URL)
  assert.match(img, /src=\{logoSrc\(netuid, logo\)\}/);
  for (const attr of ['loading="lazy"', 'fetchPriority="low"', 'decoding="async"', "width={16}", "height={16}", "alt={name}"]) assert.ok(img.includes(attr), attr);
  assert.match(img, /naturalWidth > 1 \? "on" : "none"/, "the 1 px answer shows the monogram");
  // the monogram is drawn under the logo, which fades in only once it has loaded (never an empty disc while it loads)
  assert.match(img, /\{mono\}\s*\{\/\*[\s\S]*?\*\/\}\s*<img/);
});

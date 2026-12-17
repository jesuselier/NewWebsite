// The BTCC ad bubble's logo (lib/hub/charts/bubbleAd.ts, public/swarm/coins/btcc-v1): BTCC's own white lockup at 0.55
// of the ad's diameter, its 1x, 2x and 3x files as the verify stage made them (scratchpad btcc/verify/final,
// provenance.json), pure white, small, served from our own origin; the file a canvas draws is never drawn larger than
// its own pixels. The Dec 17, 2026 review: the files sit under the coin logos' prefix, so the main site's host gets no
// new route (its /swarm/coins redirect covers them) and joinswarm.ai caches them a year as it does the coins'.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import config from "../next.config.ts";

import { AD_LOGO_DIR, AD_LOGO_PX, AD_LOGO_W, adLogo, adLogoFile } from "../lib/hub/charts/bubbleAd.ts";
import { BUBBLE_TIERS } from "../lib/hub/charts/bubbleView.ts";

const sharp = (await import("sharp")).default;
const PUB = new URL("../public/", import.meta.url);
const file = (src) => new URL(src.replace(/^\//, ""), PUB);

/** The verify stage's sha256 of each shipped file (provenance.json "final"): copied unchanged. */
const SHA = {
  "btcc-lockup-white-66w@1x.png": "c91f73e4ce9a3c018aacdae7990c429fdc7bc079a30385a77fc8d39a96fd91f5",
  "btcc-lockup-white-66w@2x.png": "58cf6e764f2d8c254c3f93946b42a1205a4ea0e9dbe8b58276521daef650a4e5",
  "btcc-lockup-white-66w@3x.png": "c73d09d9130a3a6eb1c86adf555392dee9f2d6d4a2d45eebeba932c44a82b5fb",
  "btcc-lockup-white-62w@1x.png": "d3e106493b1d05cb36bc66353a8fb715351873e6e69d352ff813d4886114b1aa",
  "btcc-lockup-white-62w@2x.png": "13f1b3364d6d9c55ad452b462a83d5e1e65baec9ad366c18bd8d5197b268117c",
  "btcc-lockup-white-62w@3x.png": "3444a61953e0adb7b6d41fde1f5b0eab77cc5cb660ad117a88f193e8e411ce6c",
  "btcc-lockup-white-57w@1x.png": "b82f472348334a5890d71a376df8d2655699edfcbdaa09a1bad38b4506ae5306",
  "btcc-lockup-white-57w@2x.png": "a94da8f04f8edcf6806bb109d69dd12caa58a05c23c22eaee1341c9456f29e85",
  "btcc-lockup-white-57w@3x.png": "780d0a864bb3ec7378190d8db1b6600a019ff3b0f832a6f2f55259b779778c1f",
};

test("adLogo: 0.55 of the ad's diameter for every bubble tier, its 1x, 2x and 3x files, the srcset the <img> takes", () => {
  assert.equal(AD_LOGO_DIR, "/swarm/coins/btcc-v1");
  for (const t of BUBBLE_TIERS) {
    const logo = adLogo(t.adR);
    assert.equal(logo.w, Math.round(0.55 * 2 * t.adR), `adR ${t.adR}`);
    assert.equal(logo.w, AD_LOGO_W[t.adR]);
    assert.deepEqual(
      logo.files.map((f) => [f.d, f.w, f.h]),
      AD_LOGO_PX[logo.w].map(([w, h], i) => [i + 1, w, h]),
    );
    logo.files.forEach((f, i) => {
      assert.equal(f.src, `/swarm/coins/btcc-v1/btcc-lockup-white-${logo.w}w@${i + 1}x.png`);
      assert.equal(f.w, logo.w * f.d, `${f.src}: the width times its density`);
    });
    assert.equal(logo.h, logo.files[0].h);
    assert.equal(logo.srcSet, logo.files.map((f) => `${f.src} ${f.d}x`).join(", "));
  }
  assert.deepEqual(
    BUBBLE_TIERS.map((t) => adLogo(t.adR).w),
    [66, 62, 57],
  );
  // a radius between the shipped ones takes the nearest
  assert.equal(adLogo(59).w, 66);
  assert.equal(adLogo(53).w, 57);
});

test("adLogoFile: the smallest file at least the logo's width times the DPR (never drawn larger), 3x past 3", () => {
  const logo = adLogo(60);
  const d = (dpr) => adLogoFile(logo, dpr).d;
  assert.equal(d(1), 1);
  for (const dpr of [1.25, 1.5, 1.75, 2]) assert.equal(d(dpr), 2, `DPR ${dpr}`);
  for (const dpr of [2.25, 2.625, 3]) assert.equal(d(dpr), 3, `DPR ${dpr}`);
  assert.equal(d(4), 3);
  assert.equal(d(0), 1);
  assert.equal(d(NaN), 1);
  for (const t of BUBBLE_TIERS)
    for (const dpr of [1, 1.5, 2, 3]) {
      const f = adLogoFile(adLogo(t.adR), dpr);
      assert.ok(f.w >= adLogo(t.adR).w * dpr - 0.01, `adR ${t.adR} DPR ${dpr}: ${f.w} px for ${adLogo(t.adR).w * dpr}`);
    }
});

test("the logo's files: the verify stage's, byte for byte, each its stated size, pure white with alpha, under 32 KB in all", async () => {
  const dir = new URL("swarm/coins/btcc-v1/", PUB);
  assert.deepEqual(readdirSync(dir).sort(), Object.keys(SHA).sort(), "only the shipped files");
  let bytes = 0;
  for (const t of BUBBLE_TIERS) {
    for (const f of adLogo(t.adR).files) {
      const buf = readFileSync(file(f.src));
      bytes += statSync(file(f.src)).size;
      const name = f.src.split("/").pop();
      assert.equal(createHash("sha256").update(buf).digest("hex"), SHA[name], `${name}: sha256`);
      const meta = await sharp(buf).metadata();
      assert.deepEqual([meta.format, meta.width, meta.height, meta.channels], ["png", f.w, f.h, 4], name);
      const px = await sharp(buf).raw().toBuffer();
      let ink = 0;
      for (let i = 0; i < px.length; i += 4) {
        assert.ok(px[i] === 255 && px[i + 1] === 255 && px[i + 2] === 255, `${name}: a pixel not white`);
        if (px[i + 3] > 0) ink++;
      }
      // the lockup covers a good share of its box (a blank or a clipped file would not)
      assert.ok(ink / (f.w * f.h) > 0.2, `${name}: ${((100 * ink) / (f.w * f.h)).toFixed(0)}% inked`);
    }
  }
  assert.equal(bytes, 28520);
  assert.ok(bytes < 32 * 1024);
});

/** A next.config source ("/a/:v/:file", "/a/:path*") as a regular expression over a path, as Next matches it. */
const sourceRe = (src) =>
  new RegExp(
    `^${src
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\/:[a-z]+\*/gi, "(?:/.*)?")
      .replace(/:[a-z]+/gi, "[^/]+")}$`,
  );

test("the logo's files: under the coin logos' prefix, so the main site's host gets no new route and joinswarm.ai caches them a year", async () => {
  const SITE = [{ type: "host", value: "(?:www\\.)?martinezaccess\\.com" }];
  const SWARM = [{ type: "host", value: "(?:www\\.)?joinswarm\\.ai" }];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const srcs = BUBBLE_TIERS.flatMap((t) => adLogo(t.adR).files.map((f) => f.src));
  assert.equal(srcs.length, 9);
  // martinezaccess.com: the redirect /swarm/coins already had sends every file to joinswarm.ai, and no rule names the ad
  const redirects = await config.redirects();
  const site = redirects.filter((r) => same(r.has, SITE));
  for (const src of srcs) {
    const hit = site.filter((r) => sourceRe(r.source).test(src));
    assert.deepEqual(hit, [{ source: "/swarm/coins/:path*", has: SITE, destination: "https://www.joinswarm.ai/", permanent: false }], src);
  }
  assert.ok(!JSON.stringify(redirects).includes("/swarm/ads"), "no /swarm/ads rule");
  // joinswarm.ai: the coin logos' header rule (a year, immutable) covers each file; never on martinezaccess.com
  const headers = await config.headers();
  for (const src of srcs) {
    const hit = headers.filter((r) => sourceRe(r.source).test(src));
    assert.equal(hit.length, 1, src);
    assert.deepEqual(hit[0].missing, SITE);
    assert.deepEqual(hit[0].headers, [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]);
  }
  // and the Swarm 404 catch-all lets them through (its last beforeFiles rule)
  const rw = await config.rewrites();
  const last = rw.beforeFiles.at(-1);
  assert.ok(same(last.has, SWARM) && last.destination === "/swarm/page-not-found");
  const inner = new RegExp(`^${last.source.match(/^\/:path\((.*)\)$/)[1]}$`);
  for (const src of srcs) assert.ok(!inner.test(src.slice(1)), `${src} is served, not the 404 page`);
  // the coin logos' refresh script removes only the coins' own version folders (v<N>): the ad's folder stays
  const script = readFileSync(new URL("../scripts/refresh-coin-logos.mjs", import.meta.url), "utf8");
  assert.ok(script.includes('if (/^v\\d+$/.test(d) && d !== VERSION) rmSync(join(ROOT, "public/swarm/coins", d), { recursive: true });'));
  const folder = AD_LOGO_DIR.split("/").pop();
  assert.ok(!/^v\d+$/.test(folder), folder);
  assert.equal(AD_LOGO_DIR, `/swarm/coins/${folder}`);
  // the matcher itself, on the shapes it reads
  assert.ok(sourceRe("/swarm/coins/:v/:file").test("/swarm/coins/v1/BTC.webp"));
  assert.ok(!sourceRe("/swarm/coins/:v/:file").test("/swarm/coins/v1/x/BTC.webp"));
  assert.ok(sourceRe("/swarm/coins/:path*").test("/swarm/coins/btcc-v1/a.png"));
  assert.ok(!sourceRe("/swarm/coins/:path*").test("/swarm/coinsx/a.png"));
});

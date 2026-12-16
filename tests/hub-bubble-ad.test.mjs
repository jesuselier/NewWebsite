// The BTCC ad bubble's logo (lib/hub/charts/bubbleAd.ts, public/swarm/ads/v1): BTCC's own white lockup at 0.55 of the
// ad's diameter, its 1x, 2x and 3x files as the verify stage made them (scratchpad btcc/verify/final, provenance.json),
// pure white, small, served from our own origin; the file a canvas draws is never drawn larger than its own pixels.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";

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
  assert.equal(AD_LOGO_DIR, "/swarm/ads/v1");
  for (const t of BUBBLE_TIERS) {
    const logo = adLogo(t.adR);
    assert.equal(logo.w, Math.round(0.55 * 2 * t.adR), `adR ${t.adR}`);
    assert.equal(logo.w, AD_LOGO_W[t.adR]);
    assert.deepEqual(
      logo.files.map((f) => [f.d, f.w, f.h]),
      AD_LOGO_PX[logo.w].map(([w, h], i) => [i + 1, w, h]),
    );
    logo.files.forEach((f, i) => {
      assert.equal(f.src, `/swarm/ads/v1/btcc-lockup-white-${logo.w}w@${i + 1}x.png`);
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
  const dir = new URL("swarm/ads/v1/", PUB);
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

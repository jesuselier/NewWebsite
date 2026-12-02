import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANALYTICS_QUEUE_JS, ANALYTICS_SRC, WHOP_PIXEL_JS } from "../lib/hub/pixel.ts";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

test("the hub's Whop Pixel is the build script's, character for character", () => {
  const constant = read("scripts/build-swarm-site.mjs").match(/^const WHOP_PIXEL = (".*");$/m);
  assert.ok(constant, "WHOP_PIXEL constant not found in scripts/build-swarm-site.mjs");
  assert.equal(`<script>${WHOP_PIXEL_JS}</script>`, JSON.parse(constant[1]));
});

test("the built pitch carries the same Pixel and the same analytics queue", () => {
  const pitch = read("public/swarm-site/index.html");
  assert.equal(pitch.split(`<script>${WHOP_PIXEL_JS}</script>`).length - 1, 1);
  assert.ok(pitch.includes(`<script>${ANALYTICS_QUEUE_JS}</script>\n<script defer src="${ANALYTICS_SRC}"></script>`));
});

test("the Swarm layout renders the Pixel in <head> and the analytics at the end of <body>", () => {
  const layout = read("app/(swarm)/layout.tsx");
  const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
  assert.equal(head.split("WHOP_PIXEL_JS").length - 1, 1);
  const body = layout.slice(layout.indexOf("<body"), layout.indexOf("</body>"));
  assert.ok(body.indexOf("ANALYTICS_QUEUE_JS") > body.indexOf("{children}"));
  assert.ok(body.indexOf("ANALYTICS_SRC") > body.indexOf("ANALYTICS_QUEUE_JS"));
  assert.ok(!/@vercel\/analytics/.test(layout), "the Swarm layout must not also load @vercel/analytics");
});

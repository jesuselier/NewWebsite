// The Whale tracker is gone from the hub (Jesus, Dec 15, 2026: "take off whale tracker"): its section and its one
// panel (Long vs short), the nav and menu entry, its Sources and method group, its CSS, its chart layout and the page
// title, description and share card that named it. The whale read itself (getWhales, hub-whales-v6) is not checked
// here: the TAO perp panel's Whales net still reads TAO's row of it, and it goes when that panel does.
// Like the hub's other guards these read the sources.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as definitions from "../lib/hub/definitions.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
/** Every file under a folder, as paths from the repo root. */
const walk = (dir) =>
  readdirSync(new URL(dir, root), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(fileURLToPath(root), join(e.parentPath, e.name)).replace(/\\/g, "/"));
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/<!--[\s\S]*?-->/g, "");

test("the tracker's files are deleted: its section, chart, words and tiles, CSS and pure layout", () => {
  for (const f of [
    `${HUB}_components/Whales.tsx`,
    `${HUB}_components/charts/LongShortChart.tsx`,
    `${HUB}_components/charts/WhaleWords.tsx`,
    `${HUB}charts-whales.css`,
    "lib/hub/charts/longShort.ts",
    "lib/hub/charts/tiles.ts",
    // the liquidation levels panel left in hub v3 (the sentiment section replaced it); this guard lived in the
    // tracker's own test until now
    `${HUB}_components/charts/LiqLevels.tsx`,
  ]) {
    assert.ok(!existsSync(new URL(f, root)), `${f} is gone`);
  }
});

test("the nav, the mobile menu, the scrollspy and the footer groups have no Whale tracker entry", () => {
  const sidebar = read(`${HUB}_components/Sidebar.tsx`);
  const list = sidebar.match(/export const SECTIONS = \[([\s\S]*?)\] as const;/)?.[1] ?? "";
  const ids = [...list.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.includes("sentiment") && ids.includes("bittensor") && ids.includes("attention"), ids.join());
  assert.ok(!ids.includes("whales"), "no whales section in the nav");
  assert.doesNotMatch(list, /whale/i);
});

test("the page renders no whale section, imports none of its parts and keeps no Whale tracker group in Sources and method", () => {
  const page = noComments(read(`${HUB}page.tsx`));
  assert.doesNotMatch(page, /WhaleSection|_components\/Whales|charts-whales\.css|WHALE_DEFINITIONS/);
  assert.ok(!("WHALE_DEFINITIONS" in definitions), "definitions.ts exports no WHALE_DEFINITIONS");
  // no definition the footer shows names the section or its panel
  for (const [name, list] of Object.entries(definitions)) {
    if (!Array.isArray(list)) continue;
    for (const d of list) assert.doesNotMatch(`${d.term} ${d.text}`, /whale tracker|long vs short/i, `${name}: ${d.term}`);
  }
  for (const d of definitions.bittensorDefinitions()) assert.doesNotMatch(`${d.term} ${d.text}`, /whale tracker|long vs short/i, d.term);
});

test("no hub source draws the section, its panel or their anchors, and no hub CSS styles them", () => {
  for (const f of walk(HUB)) {
    if (!/\.(tsx?|css)$/.test(f)) continue;
    const src = noComments(read(f));
    assert.doesNotMatch(src, /id="(?:whales|longshort)"|#whales\b|#longshort\b|longshort-fig|"Whale tracker"|title="Long vs short"/, f);
    if (f.endsWith(".css")) assert.doesNotMatch(src, /\.ls-(?:p|pv|src|empty)\b/, f);
  }
});

test("the title, description, share card alt and share card copy no longer name Hyperliquid whales", () => {
  const page = read(`${HUB}page.tsx`);
  const title = page.match(/const TITLE = "([^"]+)";/)?.[1];
  const description = page.match(/const DESCRIPTION =\s*"([^"]+)";/)?.[1];
  const alt = page.match(/const OG_IMAGE = \{[\s\S]*?alt: "([^"]+)"/)?.[1];
  assert.ok(title && description && alt, "found the title, the description and the alt");
  for (const t of [title, description, alt]) {
    assert.doesNotMatch(t, /whale/i);
    assert.doesNotMatch(t, /[\u2013\u2014]/, "no dashes");
  }
  assert.match(title, /^Swarm Data Hub: /);
  assert.match(alt, /^Swarm Data Hub/);
  // the card's own text (its source; the PNG is rendered from it by render.mjs), comments aside
  const card = noComments(read("design-lab/landing/hub-og/share-og.html")).replace(/<script>[\s\S]*?<\/script>/g, "");
  assert.doesNotMatch(card, /whale/i);
  assert.match(card, /<h1 class="h">Swarm<br>Data Hub<\/h1>/);
});

test("no Swarm page promises the tracker: /join and the legal pages, their structured data, the hub's layout", () => {
  const files = [
    ...readdirSync(new URL("public/swarm-site/", root)).filter((f) => f.endsWith(".html")).map((f) => `public/swarm-site/${f}`),
    "design-lab/landing/swarm-site/structured-data.json",
    "app/(swarm)/layout.tsx",
  ];
  assert.ok(files.includes("public/swarm-site/index.html"), "the pitch at /join is checked");
  for (const f of files) assert.doesNotMatch(read(f), /whale/i, f);
});

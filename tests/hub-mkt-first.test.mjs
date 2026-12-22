// The crypto heatmap first (Jesus, Dec 17, 2026): "put crypto heatmap at the top, fear & greed index at the bottom /
// Then Tao price, subnet heatmap, etc." The Market sentiment section's two panels swap: the Crypto heatmap is the
// page's first panel, Trending subnets (since Dec 21, 2026, in Fear & Greed's place; the macro table went into the
// heatmap's panel the same day) comes after it, then the Bittensor section as before (tests/hub-bt-order.test.mjs pins its own order).
// The section keeps its id, title and sidebar entry (design-lab/landing/HUB-NOTES.md, "Dec 17, 2026: Crypto heatmap
// first").
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const C = `${HUB}_components/`;
const sentiment = read(`${C}SentimentSection.tsx`);
const page = read(`${HUB}page.tsx`);

/** Where `s` (text, or a pattern with any spacing) is in `src`, once. */
const once = (src, s, what) => {
  if (s instanceof RegExp) {
    const all = [...src.matchAll(new RegExp(s.source, "g"))];
    assert.equal(all.length, 1, `${what}: ${s} once`);
    return all[0].index;
  }
  const at = src.indexOf(s);
  assert.ok(at >= 0, `${what}: ${s}`);
  assert.equal(src.indexOf(s, at + 1), -1, `${what}: ${s} once`);
  return at;
};

test("Market sentiment: the crypto heatmap first, then the Trending panel, nothing else in the section", () => {
  const sec = once(sentiment, /<Section\s+id="sentiment"\s+title="Market sentiment"\s+updated=\{null\}\s+quiet\s*>/, "the section");
  const hm = once(sentiment, /<MarketHeatmap\s+marks=\{marks\}\s+renderedAt=\{renderedAt\}\s*\/>/, "the crypto heatmap");
  const trend = once(sentiment, /<PanelShell\s+id="trending"/, "the Trending panel");
  const end = once(sentiment, "</Section>", "the section's end");
  assert.ok(sec < hm && hm < trend && trend < end, "the section, the crypto heatmap, the Trending panel, the end");
  // nothing between the section's head and the heatmap but a comment, and nothing after the Trending panel
  assert.match(sentiment.slice(sec, hm), /^<Section\s[^>]*>\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?$/);
  assert.match(sentiment, /<\/PanelShell>\s*<\/Section>/);
  // the Trending panel: a link to the old one still lands on it, the subnets alone (the macro table is the heatmap's)
  assert.match(sentiment, /aliases=\{\["sentiment-btc"\]\}/);
  const list = once(sentiment, /<TrendingView\s+\{\.\.\.trend\}\s*\/>/, "the subnets");
  assert.ok(trend < list && list < end);
  assert.ok(!/<MacroTable\b/.test(sentiment), "the macro table left the Trending panel");
  // the heatmap is the panel of that id
  assert.match(read(`${C}MarketHeatmap.tsx`), /\bid="crypto-heatmap"/);
});

test("the page: the h1, Market sentiment, then Bittensor; the section keeps its id, title and sidebar entry", () => {
  const h1 = once(page, "<h1>Bittensor analytics</h1>", "the h1");
  const snt = once(page, /<SentimentSection\s/, "Market sentiment");
  const bt = once(page, /<BittensorSection\s/, "Bittensor");
  assert.ok(h1 < snt && snt < bt);
  // only the Updated stamp and the intro's end between the h1 and the section
  assert.match(page.slice(h1, snt), /^<h1>[^<]*<\/h1>\s*<Updated [^>]*\/>\s*<\/div>\s*$/);
  assert.match(read(`${C}Sidebar.tsx`), /\{\s*id: "sentiment",\s*label: "Market sentiment"\s*\},\s*\{\s*id: "bittensor",\s*label: "Bittensor"\s*\},/);
  // the stored view's mark is set before the panels, whatever their order
  assert.ok(page.indexOf("heatViewScript()") < page.indexOf('<main className="main"'));
});

test("the built hub (when present): the crypto heatmap is the first panel, Trending second, then TAO price and the subnet heatmap", (t) => {
  const file = new URL("../.next/server/app/swarm/hub.html", import.meta.url);
  if (!existsSync(file)) {
    t.skip("no build output (.next/server/app/swarm/hub.html): run npm run build first");
    return;
  }
  const html = readFileSync(file, "utf8");
  const main = html.slice(html.indexOf('<main class="main" id="main"'));
  // every panel and section in page order
  const ids = [...main.matchAll(/<section class="(?:sec|panel)\b[^"]*" id="([^"]+)"/g)].map((m) => m[1]);
  const at = (id) => {
    const i = ids.indexOf(id);
    assert.ok(i >= 0, `#${id} on the page`);
    return i;
  };
  assert.deepEqual(ids.slice(0, 3), ["sentiment", "crypto-heatmap", "trending"], "the section, the heatmap, Trending");
  assert.equal(at("bittensor"), 3, "then the Bittensor section");
  // the Bittensor section as before: the announcements (with the bot token) first, then TAO price and the subnet heatmap
  const bt = ids.slice(4).filter((id) => id !== "announcements");
  assert.deepEqual(bt.slice(0, 2), ["tao", "subnet-heatmap"]);
  assert.ok(at("trending") < at("tao") && at("crypto-heatmap") < at("subnet-heatmap"));
  // the outline: the h1, Market sentiment, the two panels' h3s in their new order, then Bittensor's h2
  const heads = [...main.matchAll(/<(h[1-3])\b([^>]*)>/g)].map((m) => [m[1], m[2].match(/\bid="([^"]+)"/)?.[1]].filter(Boolean).join(" "));
  assert.deepEqual(heads.slice(0, 5), ["h1", "h2 sentiment-h", "h3 crypto-heatmap-t", "h3 trending-t", "h2 bittensor-h"]);
  assert.match(heads[5], /^h3 /, "a Bittensor panel's h3 next");
  // the crypto heatmap's figure (the one the Bubbles view reserves its height for) before the Trending panel, which
  // keeps the old anchor
  assert.ok(main.indexOf('<div class="hm-fig" data-hk="mkt">') < main.indexOf('id="trending"'));
  assert.equal(main.split('id="sentiment-btc"').length, 2);
  // the skip link and the stored view's script before the page's content, one JSON-LD
  assert.ok(html.indexOf('<a class="skip" href="#main">') < html.indexOf('<main class="main" id="main"'));
  assert.equal((html.match(/<script type="application\/ld\+json">/g) || []).length, 1);
});

test("the page's Updated stamp follows the crypto heatmap, its first panel, live with its marks, and is said once", () => {
  // the heatmap's time when it shows (the same rule as MarketHeatmap's: marks read and at least one coin), live with the
  // marks source; the Trending panel's time when it does not. The Trending panel keeps its own
  assert.match(sentiment, /const heatAt = marks\.ok && marketCoins\(marks\.data\.coins\)\.length \? marks\.asOf : null;/);
  assert.match(sentiment, /return heatAt !== null \? \{ at: heatAt, live: "marks" \} : \{ at: bittensor\.ok \? bittensor\.asOf : null \};/);
  assert.match(page, /<Updated \{\.\.\.headAt\(marks, bittensor\)\} \/>/);
  assert.ok(!/LiveClock/.test(read(`${C}MarketHeatmap.tsx`)), "no second clock in the panel under it");
  assert.match(read(`${C}MarketHeatmap.tsx`), /asOf=\{m && coins\.length \? m\.asOf : null\}/);
  assert.match(read(`${C}MarketHeatmap.tsx`), /const coins = m \? marketCoins\(m\.data\.coins\) : \[\];/);
  assert.match(sentiment, /<PanelShell\s+id="trending"[\s\S]*?asOf=\{asOf\}/);
});

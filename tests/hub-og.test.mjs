// The share cards (Jesus, Dec 15, 2026: "Swarm Data Hub would be good"; Dec 28, 2026: the hub is for members, so no card
// of a members' page may call it free): committed 1200x630 PNGs rendered from design-lab/landing/hub-og/share-og.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const src = read("design-lab/landing/hub-og/share-og.html").replace(/<!--[\s\S]*?-->/g, "");
const PAGES = { front: "front", hub: "hub", whales: "whales", terminal: "terminal", trending: "trending", portfolio: "portfolio", crypto: "crypto", scores: "subnets/scores", subnets: "subnets" };

for (const [card, at] of Object.entries(PAGES)) {
  test(`share card ${card}: its page uses it, a 1200x630 PNG in public/, with alt text and no dashes`, () => {
    const page = read(`app/(swarm)/swarm/${at}/page.tsx`);
    const image = page.match(/const OG_IMAGE = \{[\s\S]*?\};/)[0];
    const url = image.match(/url: "([^"]+)"/)[1];
    // ?v=3: a network that kept the picture before fetches the new one
    assert.equal(url, `/brand/swarm/social/swarm-${card}-share-1200x630.png?v=3`);
    const file = new URL(`../public${url.split("?")[0]}`, import.meta.url);
    assert.ok(existsSync(file), "the card is committed");
    const png = readFileSync(file);
    assert.equal(png.subarray(1, 4).toString("latin1"), "PNG");
    assert.equal(png.readUInt32BE(16), 1200, "width");
    assert.equal(png.readUInt32BE(20), 630, "height");
    assert.ok(png.length < 300_000, `small enough to fetch fast (${png.length} bytes)`);
    assert.doesNotMatch(image, /[\u2013\u2014]/);
    assert.match(page, /openGraph: \{[^}]*images: \[OG_IMAGE\]/);
    assert.match(page, /twitter: \{[^}]*images: \[OG_IMAGE\]/);
    // free only where it is
    const words = src.match(new RegExp(`${card}: \\{ h: [^}]*\\}`))[0];
    (card === "subnets" ? assert.match : assert.doesNotMatch)(words, /free/i);
    assert.ok(words.includes(card === "front" ? `joinswarm.ai"` : `joinswarm.ai/${at}"`));
  });
}

test("share cards: the site's own fonts and its swarm of subnets, no gold", () => {
  assert.match(src, /src="hive\.webp"/);
  assert.match(src, /Bricolage Grotesque/);
  assert.match(src, /Host Grotesk/);
  assert.doesNotMatch(src, /swarm-gold|#F5C542|[\u2013\u2014]|Unbounded|free crypto charts/i);
});

test("the front page's share picture: TAO's price now, the page's own numbers, at a new address each time it is made", () => {
  assert.match(read("app/(swarm)/swarm/price/page.tsx"), /tao\/card\?t=\$\{Math\.floor\(\(price\?\.at \?\? 0\) \/ 60_000\)\}/);
  const card = read("app/(swarm)/swarm/api/hub/tao/card/route.ts");
  assert.match(card, /getPrice\(\)/);
  assert.ok(!/request|searchParams/i.test(card), "nothing from the request");
});

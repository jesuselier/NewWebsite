// The hub's share card (Jesus, Dec 15, 2026: "Swarm Data Hub would be good"): page.tsx points og:image and
// twitter:image at a committed 1200x630 PNG rendered from design-lab/landing/hub-og/share-og.html.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const page = readFileSync(new URL("../app/(swarm)/swarm/hub/page.tsx", import.meta.url), "utf8");

test("hub share card: page.tsx uses the Data Hub card, a 1200x630 PNG in public/, with alt text and no dashes", () => {
  const url = page.match(/const OG_IMAGE = \{\s*url: "([^"]+)"/)?.[1];
  assert.equal(url, "/brand/swarm/social/swarm-hub-og-2-1200x630.png");
  const file = new URL(`../public${url}`, import.meta.url);
  assert.ok(existsSync(file), "the card is committed");
  const png = readFileSync(file);
  assert.equal(png.subarray(1, 4).toString("latin1"), "PNG");
  assert.equal(png.readUInt32BE(16), 1200, "width");
  assert.equal(png.readUInt32BE(20), 630, "height");
  assert.ok(png.length < 300_000, `small enough to fetch fast (${png.length} bytes)`);
  const alt = page.match(/const OG_IMAGE = \{[\s\S]*?alt: "([^"]+)"/)?.[1] ?? "";
  assert.match(alt, /^Swarm Data Hub/);
  assert.doesNotMatch(alt, /[–—]/);
  // it names what the hub shows (Dec 21, 2026: trending subnets; BTC sentiment and the whales are gone)
  assert.match(alt, /trending subnets/);
  assert.doesNotMatch(alt, /sentiment|whale/i);
  assert.match(page, /openGraph: \{[^}]*images: \[OG_IMAGE\]/);
  assert.match(page, /twitter: \{[^}]*images: \[OG_IMAGE\]/);
});

test("hub share card: its source text is the card's text, set in the kit fonts, no gold but the mark's core", () => {
  const src = readFileSync(new URL("../design-lab/landing/hub-og/share-og.html", import.meta.url), "utf8");
  assert.match(src, /<h1 class="h">Swarm<br>Data Hub<\/h1>/);
  assert.match(src, /<li><b>Bittensor<\/b> · trending subnets<\/li>\s*<li><b>Crypto<\/b> · bubbles and heatmap<\/li>/);
  assert.doesNotMatch(src.replace(/<!--[\s\S]*?-->/g, ""), /swarm-gold|#F5C542|[–—]/i);
});

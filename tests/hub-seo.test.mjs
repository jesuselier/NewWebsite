// Dec 16, 2026: the home page (the hub, joinswarm.ai/) named for search. Jesus: "can we have the website properly SEO
// for "Bittensor Analytics" or "Bittensor Subnet Analaytics"". The title, description, h1, the Bittensor section's h2, the
// footer's Bittensor group (its title and a first "Covers" line) and the JSON-LD say the two phrases; the sidebar and
// menu keep "Bittensor"; og and twitter get back the layout's site name, locale, type, card and creator (Next merges
// metadata shallowly); /join and its structured data stay exactly as they were (design-lab/landing/HUB-NOTES.md,
// "Dec 16, 2026: SEO for Bittensor analytics").
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const page = read(`${HUB}page.tsx`);

const TITLE = "Bittensor Subnet Analytics and TAO Price | Swarm Data Hub";
const DESCRIPTION =
  "Free Bittensor analytics: TAO price, subnet screener and heatmap, stake flow, subnet shorts, emission share, supply and halving, plus BTC Fear and Greed.";

// the site's rules for anything a crawler or a share card reads: no dashes, none of the banned words, no claims, no
// cadence (a strict list: none of these words at all), never the main site
const BANNED = /locked in|forever|for life|lifetime|coming soon|#1|\bbest\b|most accurate|guarantee/i;
const CADENCE = /\b(?:every|hourly|daily|live|real-time|updated|refresh(?:es|ed)?|minutes?|seconds?)\b|\b\d+\s*(?:s|sec|min|h)\b/i;
const rules = (t, what) => {
  assert.doesNotMatch(t, /[\u2013\u2014]/, `${what}: no en or em dash`);
  assert.doesNotMatch(t, BANNED, `${what}: no banned word or claim`);
  assert.doesNotMatch(t, CADENCE, `${what}: no cadence`);
  assert.doesNotMatch(t, /martinezaccess/i, `${what}: never the main site`);
};

test("title and description: the exact copy, the two phrases, within Google's lengths, the site's rules", () => {
  assert.equal(page.match(/const TITLE = "([^"]+)";/)?.[1], TITLE);
  assert.equal(page.match(/const DESCRIPTION =\s*"([^"]+)";/)?.[1], DESCRIPTION);
  assert.ok(TITLE.length <= 60, `title ${TITLE.length} characters`);
  assert.ok(DESCRIPTION.length <= 155, `description ${DESCRIPTION.length} characters`);
  assert.ok(TITLE.startsWith("Bittensor Subnet Analytics"), "the phrase first");
  assert.ok(TITLE.endsWith("| Swarm Data Hub"), "the brand last");
  assert.ok(DESCRIPTION.startsWith("Free Bittensor analytics: "));
  for (const [t, what] of [[TITLE, "title"], [DESCRIPTION, "description"]]) rules(t, what);
});

test("metadata: one TITLE and DESCRIPTION everywhere, and og and twitter keep the layout's site name, locale, type, card and creator", () => {
  assert.match(page, /^\s*title: TITLE,\s*description: DESCRIPTION,/m);
  const og = page.match(/openGraph: \{([^}]*)\}/)?.[1] ?? "";
  const tw = page.match(/twitter: \{([^}]*)\}/)?.[1] ?? "";
  // Next replaces a nested object whole (generate-metadata.md, "Merging"): every field the layout set is here again
  for (const f of ['siteName: "Swarm"', 'locale: "en_US"', 'type: "website"', "title: TITLE", "description: DESCRIPTION", 'url: "/"', "images: [OG_IMAGE]"]) {
    assert.ok(og.includes(f), `openGraph has ${f}`);
  }
  for (const f of ['card: "summary_large_image"', 'creator: "@JesusMartinez"', "title: TITLE", "description: DESCRIPTION", "images: [OG_IMAGE]"]) {
    assert.ok(tw.includes(f), `twitter has ${f}`);
  }
  // the layout's own values, which these repeat
  const layout = read("app/(swarm)/layout.tsx");
  assert.match(layout, /openGraph: \{ siteName: "Swarm", locale: "en_US", type: "website" \}/);
  assert.match(layout, /twitter: \{ card: "summary_large_image", creator: "@JesusMartinez" \}/);
  // a favicon larger than 48 px for search results, a file that exists at that size
  assert.match(layout, /\{ url: "\/brand\/swarm\/icons\/app-icon-512\.png", sizes: "512x512", type: "image\/png" \}/);
  const png = readFileSync(new URL("public/brand/swarm/icons/app-icon-512.png", root));
  assert.equal(png.readUInt32BE(16), 512);
  assert.equal(png.readUInt32BE(20), 512);
});

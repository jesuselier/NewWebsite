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
import { COVERS, bittensorDefinitions } from "../lib/hub/definitions.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const page = read(`${HUB}page.tsx`);

const TITLE = "Bittensor Subnet Analytics and TAO Price | Swarm Data Hub";
const DESCRIPTION =
  "Free Bittensor analytics: TAO price, subnet screener and heatmap, stake flow, subnet shorts, emission share, supply and halving, plus BTC Fear and Greed.";
const H1 = "Swarm data hub: Bittensor analytics";
const H2 = "Bittensor subnet analytics";
const COVERS_TEXT =
  "TAO price in USD or BTC; each subnet's price, market cap, volume and flow (Subnet heatmap, Subnet screener); Sum of subnet prices; Stake flow; Subnet shorts; Supply and halving; Staking; Emission share; Deregistration watch; TAO DCA.";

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
  for (const [t, what] of [[TITLE, "title"], [DESCRIPTION, "description"], [H1, "h1"], [H2, "h2"], [COVERS_TEXT, "Covers"]]) rules(t, what);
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

test("headings: the h1 and the Bittensor h2 name the phrases; the sidebar, the menu and the jump bar keep Bittensor", () => {
  assert.equal([...page.matchAll(/<h1>([^<]*)<\/h1>/g)].map((m) => m[1]).join("|"), H1);
  const bt = read(`${HUB}_components/BittensorSection.tsx`);
  assert.match(bt, new RegExp(`<Section id="bittensor" title="${H2}" updated=`));
  assert.match(read(`${HUB}_components/Sidebar.tsx`), /\{ id: "bittensor", label: "Bittensor" \}/);
  assert.match(read(`${HUB}_components/BtJump.tsx`), /<nav className="bt-jump" aria-label="Bittensor" /);
});

test("the footer's Bittensor group: titled as the section, Covers first, naming only panels that are on the page", () => {
  assert.match(page, new RegExp(`\\{ title: "${H2}", items: bittensorDefinitions\\(\\{ announcements: announcements\\.length > 0 \\}\\) \\}`));
  assert.deepEqual(COVERS, { term: "Covers", text: COVERS_TEXT });
  for (const on of [false, true]) assert.deepEqual(bittensorDefinitions({ announcements: on })[0], COVERS, `first line, announcements ${on}`);
  assert.ok(COVERS_TEXT.length <= 244, "a line, not a block (tests/hub-bt-blank.test.mjs)");
  // every panel it names is a panel title in the section, in the page's order
  const named = ["TAO price", "Subnet heatmap", "Subnet screener", "Sum of subnet prices", "Stake flow", "Subnet shorts", "Supply and halving", "Staking", "Emission share", "Deregistration watch", "TAO DCA"];
  const at = named.map((n) => COVERS_TEXT.indexOf(n));
  assert.ok(at.every((x, i) => x >= 0 && (i === 0 || x > at[i - 1])), "named in the page's order");
  const titles = new Set();
  for (const f of ["BittensorSection.tsx", "SubnetHeatmap.tsx", "StakeFlowPanel.tsx", "ShortsPanel.tsx", "SupplyPanel.tsx", "StakingPanel.tsx"]) {
    for (const [, t] of read(`${HUB}_components/${f}`).matchAll(/^\s*title="([^"]+)"$/gm)) titles.add(t);
  }
  for (const n of named) assert.ok(titles.has(n), `${n} is a panel title`);
});

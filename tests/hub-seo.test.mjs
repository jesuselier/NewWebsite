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
const KEYWORDS = "Bittensor analytics, Bittensor subnet analytics, TAO price, subnet screener, subnet heatmap, subnet shorts";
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
  assert.equal(page.match(/const KEYWORDS = "([^"]+)";/)?.[1], KEYWORDS);
  assert.ok(TITLE.length <= 60, `title ${TITLE.length} characters`);
  assert.ok(DESCRIPTION.length <= 155, `description ${DESCRIPTION.length} characters`);
  assert.ok(TITLE.startsWith("Bittensor Subnet Analytics"), "the phrase first");
  assert.ok(TITLE.endsWith("| Swarm Data Hub"), "the brand last");
  assert.ok(DESCRIPTION.startsWith("Free Bittensor analytics: "));
  for (const [t, what] of [[TITLE, "title"], [DESCRIPTION, "description"], [KEYWORDS, "keywords"], [H1, "h1"], [H2, "h2"], [COVERS_TEXT, "Covers"]]) rules(t, what);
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

test("JSON-LD in page.tsx: the WebPage is about Bittensor, published by Swarm, modified at the render's time", () => {
  assert.match(page, /function jsonLd\(renderedAt: number\): string \{/);
  assert.match(page, /dangerouslySetInnerHTML=\{\{ __html: jsonLd\(renderedAt\) \}\}/);
  assert.match(page, /dateModified: new Date\(renderedAt\)\.toISOString\(\),/);
  assert.match(page, /about: \[\{ "@type": "Thing", name: "Bittensor", sameAs: "https:\/\/www\.bittensor\.com\/" \}\],/);
  assert.match(page, /publisher: \{ "@id": `\$\{SWARM_ORIGIN\}\/#organization` \},/);
  assert.match(page, /keywords: KEYWORDS,/);
  // the hub's own copy of the WebSite node adds the name; the shared file does not change
  assert.match(page, /n\["@type"\] === "WebSite" \? \{ \.\.\.n, alternateName: \[\.\.\.\(n\.alternateName \?\? \[\]\), "Swarm Data Hub"\] \} : n/);
});

test("/join and its structured data are unchanged by the hub's SEO", () => {
  // the shared structured data: /join's WebSite keeps its one alternate name
  const sd = JSON.parse(read("design-lab/landing/swarm-site/structured-data.json"));
  assert.deepEqual(sd["@graph"].find((n) => n["@type"] === "WebSite").alternateName, ["joinswarm.ai"]);
  // /join's built HTML, byte for byte as before the change (Dec 16, 2026). If /join is changed on purpose, rebuild it
  // (scripts/build-swarm-site.mjs) and put its new hash here
  const join = readFileSync(new URL("public/swarm-site/index.html", root));
  assert.equal(createHash("sha256").update(join).digest("hex"), "6dbcbbdb06eda7d07171b235c372e69d9b04af5e5eb386ae80970bab7107c156", "public/swarm-site/index.html");
  const text = join.toString("utf8");
  assert.match(text, /<title>Swarm: AI Crypto Trading Community by JM Crypto<\/title>/);
  assert.ok(!/Swarm Data Hub|Bittensor (?:subnet )?analytics/i.test(text), "none of the hub's new copy on /join");
});

test("the built hub (when present): one title, h1 and JSON-LD, the og and twitter fields, the graph resolves", (t) => {
  const file = new URL(".next/server/app/swarm/hub.html", root);
  if (!existsSync(file)) {
    t.skip("no build output (.next/server/app/swarm/hub.html): run npm run build first");
    return;
  }
  const html = readFileSync(file, "utf8");
  const one = (re, what) => {
    const all = [...html.matchAll(re)];
    assert.equal(all.length, 1, `${what}: ${all.length}`);
    return all[0];
  };
  const amp = (s) => s.replaceAll("&amp;", "&").replaceAll("&#x27;", "'").replaceAll("&quot;", '"');
  assert.equal(one(/<title>([^<]*)<\/title>/g, "title")[1], TITLE);
  assert.equal(amp(one(/<meta name="description" content="([^"]*)"\/>/g, "description")[1]), DESCRIPTION);
  assert.equal(one(/<h1>([^<]*)<\/h1>/g, "h1")[1], H1);
  assert.equal(one(/<h2 class="sec-t" id="bittensor-h">([^<]*)<\/h2>/g, "Bittensor h2")[1], H2);
  one(/<link rel="canonical" href="https:\/\/www\.joinswarm\.ai"\/>/g, "canonical");
  one(/<meta name="robots" content="index, follow, max-image-preview:large"\/>/g, "robots");
  for (const [k, v] of [
    ['property="og:site_name"', "Swarm"],
    ['property="og:locale"', "en_US"],
    ['property="og:type"', "website"],
    ['property="og:title"', TITLE],
    ['property="og:description"', DESCRIPTION],
    ['name="twitter:card"', "summary_large_image"],
    ['name="twitter:creator"', "@JesusMartinez"],
    ['name="twitter:title"', TITLE],
    ['name="twitter:description"', DESCRIPTION],
  ]) {
    assert.equal(amp(one(new RegExp(`<meta ${k} content="([^"]*)"/>`, "g"), k)[1]), v, k);
  }
  one(/<link rel="icon" href="\/brand\/swarm\/icons\/app-icon-512\.png" sizes="512x512" type="image\/png"\/>/g, "512 px icon");
  // the footer: the group's title, then Covers first (React writes an apostrophe as &#x27;)
  const group = `<p class="meth-h" id="method-2">${H2}</p><dl aria-labelledby="method-2"><div><dt>Covers</dt><dd>${COVERS_TEXT.replaceAll("'", "&#x27;")}</dd></div><div><dt>Source</dt>`;
  assert.ok(html.includes(group), "the footer's Bittensor group: its title, then Covers, then Source");
  // the sidebar's and menu's label is still the one word
  assert.ok((html.match(/<span class="nav-t">Bittensor<\/span>/g) || []).length >= 1);

  const ld = JSON.parse(one(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, "JSON-LD")[1]);
  assert.equal(ld["@context"], "https://schema.org");
  const nodes = ld["@graph"];
  assert.deepEqual(nodes.map((n) => n["@type"]), ["WebSite", "Organization", "Person", "WebPage"]);
  const ids = new Set(nodes.map((n) => n["@id"]));
  const refs = [];
  const walk = (v, path) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === "object") {
      if (Object.keys(v).length === 1 && v["@id"]) refs.push([path, v["@id"]]);
      for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
    } else if (typeof v === "string" && !path.endsWith(".dateModified") && !path.endsWith(".email")) {
      rules(v, path);
    }
    if (v && typeof v === "object" && !Array.isArray(v) && v["@type"]) {
      assert.ok(!/AggregateRating|Review|Product|Dataset|SoftwareApplication|WebApplication|FAQPage/.test(v["@type"]), `${path}: ${v["@type"]}`);
    }
  };
  walk(ld, "ld");
  assert.ok(refs.length >= 4);
  for (const [path, id] of refs) assert.ok(ids.has(id), `${path} points at ${id}, which is in the graph`);
  const site = nodes.find((n) => n["@type"] === "WebSite");
  assert.deepEqual(site.alternateName, ["joinswarm.ai", "Swarm Data Hub"]);
  const wp = nodes.find((n) => n["@type"] === "WebPage");
  assert.equal(wp.name, TITLE);
  assert.equal(wp.description, DESCRIPTION);
  assert.equal(wp.url, "https://www.joinswarm.ai/");
  assert.deepEqual(wp.about, [{ "@type": "Thing", name: "Bittensor", sameAs: "https://www.bittensor.com/" }]);
  assert.deepEqual(wp.publisher, { "@id": "https://www.joinswarm.ai/#organization" });
  assert.deepEqual(wp.isPartOf, { "@id": "https://www.joinswarm.ai/#website" });
  assert.equal(wp.keywords, KEYWORDS);
  // a timestamp, the render's own (the main element carries it), never words about how often
  assert.match(wp.dateModified, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const rendered = Number(html.match(/data-rendered-at="(\d+)"/)?.[1]);
  assert.equal(wp.dateModified, new Date(rendered).toISOString());
});

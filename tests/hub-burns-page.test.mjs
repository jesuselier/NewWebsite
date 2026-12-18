// The burns page's designed page (joinswarm.ai/burns, Dec 17, 2026, Build C): its title and description, the share
// card, the words it never uses, the τ glyph's face, the colours that stay clear of the logo's gold, at most 5 tiles a
// panel, and the "Live" pill that only the browser shows. The sources are read as text, like the hub's other guards.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const BURNS = "app/(swarm)/swarm/burns/";
const COMP = `${BURNS}_components/`;
const files = (dir, re) =>
  readdirSync(new URL(dir, root))
    .filter((f) => re.test(f))
    .map((f) => dir + f);
const TSX = files(COMP, /\.tsx?$/);
const PANELS = ["Ledger", "BurnRate", "ByDay", "BySubnet", "Sources", "PoolTax", "AlphaBurned"].map((n) => `${COMP}${n}.tsx`);

// hub-seo.test.mjs's lists: never these words, and (in the title, description, h1, panel titles and How text) no
// cadence word at all
const BANNED = /locked in|forever|for life|lifetime|coming soon|#1|\bbest\b|most accurate|guarantee/i;
const CADENCE = /\b(?:every|hourly|daily|live|real-time|updated|refresh(?:es|ed)?|minutes?|seconds?)\b|\b\d+\s*(?:s|sec|min|h)\b/i;
const DASH = /[\u2013\u2014]/;

const GOLD = [0xf5, 0xc5, 0x42];
const rgb = (hex) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const dist = (c) => Math.hypot(c[0] - GOLD[0], c[1] - GOLD[1], c[2] - GOLD[2]);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const stripCss = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const stripJs = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

const page = read(`${BURNS}page.tsx`);
const constant = (name) => {
  const m = new RegExp(`const ${name} =\\s*"([^"]*)";`).exec(page);
  assert.ok(m, name);
  return m[1];
};

test("title and description: exact, short enough for a result page, no banned or cadence word, no dash", () => {
  const title = constant("TITLE");
  const description = constant("DESCRIPTION");
  assert.equal(title, "Bittensor Burn Tracker: TAO Burned | Swarm Data Hub");
  assert.equal(
    description,
    "Free Bittensor burn tracker: total TAO burned, burn rate, share of minted TAO burned, burns by UTC day, the pool tax by subnet and alpha burned by subnet.",
  );
  assert.ok(title.length <= 60, `title ${title.length}`);
  assert.ok(description.length <= 155, `description ${description.length}`);
  for (const t of [title, description]) {
    assert.doesNotMatch(t, BANNED);
    assert.doesNotMatch(t, CADENCE);
    assert.doesNotMatch(t, DASH);
  }
  assert.match(page, /title: TITLE,\s*description: DESCRIPTION,\s*alternates: \{ canonical: "\/burns" \}/);
});

test("the share card: Open Graph and Twitter both carry the title, description and the 1200 by 630 card", () => {
  assert.match(page, /openGraph: \{ siteName: "Swarm", locale: "en_US", type: "website", title: TITLE, description: DESCRIPTION, url: "\/burns", images: \[OG_IMAGE\] \}/);
  assert.match(page, /twitter: \{ card: "summary_large_image", creator: "@JesusMartinez", title: TITLE, description: DESCRIPTION, images: \[OG_IMAGE\] \}/);
  assert.match(page, /url: "\/brand\/swarm\/social\/swarm-burns-og-1200x630\.png",\s*width: 1200,\s*height: 630,\s*type: "image\/png",/);
  const png = readFileSync(new URL("public/brand/swarm/social/swarm-burns-og-1200x630.png", root));
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  assert.equal(png.readUInt32BE(16), 1200, "width");
  assert.equal(png.readUInt32BE(20), 630, "height");
});

test("the h1, the panel titles and the How text hold no cadence word, no banned word and no dash", () => {
  const hero = read(`${COMP}Hero.tsx`);
  const h1 = /<h1 className="bh-h1" id="burns-h1">\s*([^<]+?)\s*<\/h1>/.exec(hero);
  assert.ok(h1, "the h1");
  assert.equal(h1[1], "TAO burned on Bittensor");
  assert.equal((page.match(/<h1\b/g) || []).length + TSX.reduce((n, f) => n + (read(f).match(/<h1\b/g) || []).length, 0), 1, "one h1");
  const texts = [h1[1]];
  for (const f of PANELS) {
    const m = /<h2 className="p-title" id="[^"]+">\s*([^<]+?)\s*<\/h2>/.exec(read(f));
    assert.ok(m, `${f}: a panel title`);
    texts.push(m[1]);
  }
  // the closing How (HowBurns.tsx HOW) and every panel's own How
  const how = read(`${COMP}HowBurns.tsx`);
  const pairs = [...how.matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)];
  assert.equal(pairs.length, 8, "8 How items");
  for (const f of PANELS) for (const m of read(f).matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)) pairs.push(m);
  assert.ok(pairs.length > 20, `${pairs.length} How items in all`);
  for (const m of pairs) texts.push(m[1], m[2]);
  assert.match(how, /<summary[^>]*>[\s\S]*?How these numbers work[\s\S]*?<\/summary>/);
  texts.push("How these numbers work");
  for (const t of texts) {
    assert.doesNotMatch(t, CADENCE, t);
    assert.doesNotMatch(t, BANNED, t);
    assert.doesNotMatch(t, DASH, t);
  }
});

test("the page's sources: no 'n/a', no banned word, no dash, never the hub's n/a formatters", () => {
  for (const f of [...TSX, `${BURNS}page.tsx`, "lib/hub/burnsPrice.ts"]) {
    const text = read(f);
    assert.doesNotMatch(text, /\bn\/a\b/i, `${f}: n/a`);
    assert.doesNotMatch(stripJs(text), BANNED, `${f}: a banned word`);
    assert.doesNotMatch(text, DASH, `${f}: a dash`);
    // the hub's formatters read "n/a" for a missing number; the burns page leaves a missing number out instead
    assert.doesNotMatch(text, /from "@\/lib\/hub\/format"/, `${f}: imports format.ts`);
  }
  for (const f of files(COMP, /\.css$/)) {
    assert.doesNotMatch(read(f), DASH, `${f}: a dash`);
    assert.doesNotMatch(stripCss(read(f)), /stroke-dasharray|#55555B/i, `${f}`);
  }
});

test("at most 5 tiles a panel", () => {
  for (const f of PANELS) {
    const n = (read(f).match(/<Tile\b/g) || []).length;
    assert.ok(n <= 5, `${f}: ${n} tiles`);
  }
});

test("'Live' is the browser's word: rendered only under `on`, which stays false until the first chain block", () => {
  const hero = read(`${COMP}Hero.tsx`);
  assert.equal((hero.match(/>Live</g) || []).length, 1, "one Live");
  assert.match(hero, /\{on \? \(\s*<>\s*<span className="bh-pip" aria-hidden="true" \/>\s*<span>Live<\/span>/);
  for (const f of TSX.filter((x) => !x.endsWith("Hero.tsx"))) assert.doesNotMatch(read(f), />\s*Live\s*</, f);
  const store = read(`${COMP}burnsStore.ts`);
  assert.match(store, /\bon: false,/);
  // the server's HTML never says it: the pill names the head's block and its time instead
  assert.match(hero, /\{on \? null : <span>\{` · \$\{stamp\(init\.head\.ts\)\}`\}<\/span>\}/);
});

test("the τ glyph: JetBrains Mono's greek file inside Hanken Grotesk, U+03C4 only", () => {
  const css = read(`${COMP}burns.css`);
  assert.match(
    css,
    /@font-face \{\s*font-family: "Hanken Grotesk";\s*font-style: normal;\s*font-weight: 400 800;\s*font-display: swap;\s*src: url\(\/swarm-site\/fonts\/jetbrains-mono-greek\.woff2\) format\("woff2"\);\s*unicode-range: U\+03C4;\s*\}/,
  );
  assert.ok(statSync(new URL("public/swarm-site/fonts/jetbrains-mono-greek.woff2", root)).size > 0);
});

test("burns.css: every Hanken Grotesk weight it declares has its Latin faces, the same files and ranges as swarm.css", () => {
  // Dec 18 review: the τ face alone at 400 800 won the match for 500 and 700, and the Latin letters at those weights
  // fell through to the system fallback (Arial on an iPhone)
  const css = stripCss(read(`${COMP}burns.css`));
  const swarm = stripCss(read("app/(swarm)/swarm.css"));
  const faces = (text) => [...text.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]).filter((f) => /font-family:\s*["']Hanken Grotesk["']/.test(f));
  const weight = (f) => /font-weight:\s*([^;]+);/.exec(f)[1].trim();
  const range = (f) => /unicode-range:\s*([^;]+?)\s*;?\s*$/.exec(f.trim())[1].trim();
  const file = (f) => /src:\s*url\(([^)]+)\)/.exec(f)[1];
  const mine = faces(css);
  assert.deepEqual([...new Set(mine.map(weight))], ["400 800"]);
  for (const w of new Set(mine.map(weight))) {
    const at = mine.filter((f) => weight(f) === w);
    for (const name of ["hanken-grotesk-latin.woff2", "hanken-grotesk-latin-ext.woff2"]) {
      const f = at.find((x) => file(x) === `/swarm-site/fonts/${name}`);
      assert.ok(f, `${name} at ${w}`);
      const theirs = faces(swarm).find((x) => file(x) === `/swarm-site/fonts/${name}`);
      assert.ok(theirs, `swarm.css loads ${name}`);
      assert.equal(range(f), range(theirs), `${name}: the same unicode range as swarm.css`);
      assert.ok(statSync(new URL(`public/swarm-site/fonts/${name}`, root)).size > 0);
    }
    assert.ok(at.some((f) => /^U\+0000-00FF\b/.test(range(f))), `${w}: a face covers U+0000-00FF`);
  }
});

test("no url-encoded gold (%23F5C542) in the hub's or the burns page's files: a data URI is never an exception", () => {
  const dirs = ["app/(swarm)/swarm/hub/", BURNS];
  const all = dirs.flatMap((d) => readdirSync(new URL(d, root), { recursive: true }).map((f) => d + String(f).replace(/\\/g, "/")).filter((f) => /\.(?:css|tsx?)$/.test(f)));
  all.push("app/(swarm)/swarm.css", "lib/hub/charts/fireShader.ts", "lib/hub/charts/fireFallback.ts");
  assert.ok(all.length > 20);
  for (const f of all) assert.doesNotMatch(read(f), /%23F5C542|%23D99A1E|rgba?\(\s*245\s*,\s*197\s*,\s*66\b/i, f);
});

test("joinswarm.ai's sitemap lists https://www.joinswarm.ai/burns, with no lastmod (chain data)", async () => {
  const src = read("app/(swarm)/swarm/sitemap.xml/route.ts");
  assert.match(src, /const entries: Entry\[\] = \[\{ path: "\/" \}, \{ path: "\/burns" \}, \.\.\.pages/);
  assert.match(read("lib/swarm.ts"), /export const SWARM_ORIGIN = "https:\/\/www\.joinswarm\.ai";/);
  const pages = JSON.parse(read("lib/swarm-pages.json"));
  assert.ok(!pages.some((p) => p.path === "/burns"), "listed once");
});

test("burns.css: no gold token, and every colour (and every 10% mix along the ember ramp) 60 or more from gold", () => {
  const css = stripCss(read(`${COMP}burns.css`));
  assert.doesNotMatch(css, /--swarm-gold|--swarm-gold-deep|#F5C542|#D99A1E|#FFF7CF|swarm-on-gold/i);
  const hexes = [...new Set([...css.matchAll(/#([0-9A-F]{6})\b/gi)].map((m) => `#${m[1].toUpperCase()}`))];
  assert.ok(hexes.length >= 10, `${hexes.length} colours`);
  for (const h of hexes) assert.ok(dist(rgb(h)) >= 60, `${h} is ${dist(rgb(h)).toFixed(1)} from gold`);
  const ramp = ["--e1", "--e2", "--e3", "--e4", "--e5", "--e6"].map((k) => {
    const m = new RegExp(`${k}: (#[0-9A-F]{6});`, "i").exec(css);
    assert.ok(m, k);
    return rgb(m[1]);
  });
  for (let i = 1; i < ramp.length; i++)
    for (let t = 0; t <= 1.0001; t += 0.1) assert.ok(dist(mix(ramp[i - 1], ramp[i], t)) >= 60, `ramp ${i} at ${t.toFixed(1)}`);
  // the hero's fire-side colours and the pool tax pair too
  for (const k of ["--hot", "--peach", "--warm", "--b-pool", "--b-other"]) assert.match(css, new RegExp(`${k}: #[0-9A-F]{6};`, "i"), k);
});

test("the gold on the page is the logo and the one Join Swarm button: the bar's button hands off, the CTA's price is text colour", () => {
  const bar = read(`${COMP}BurnsBar.tsx`);
  assert.equal((bar.match(/className="join-side bb-join"/g) || []).length, 1);
  const client = read(`${COMP}BurnsClient.tsx`);
  assert.match(client, /data-cta/);
  assert.match(stripCss(read(`${COMP}burns.css`)), /\.burns \.cta-price \.now\.gold \{ color: var\(--swarm-text\); \}/);
  for (const f of [...PANELS, `${COMP}Hero.tsx`]) assert.doesNotMatch(read(f), /btn-gold|--swarm-gold/, f);
});

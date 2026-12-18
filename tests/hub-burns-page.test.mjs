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
const PANELS = ["VideoPanel", "Ledger", "BurnRate", "ByDay", "BySubnet", "Sources", "PoolTax", "AlphaBurned"].map((n) => `${COMP}${n}.tsx`);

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
  // the closing How (HowBurns.tsx: HOW, the plain answers, and CHAIN, the nested Chain details) and every panel's own How
  const how = read(`${COMP}HowBurns.tsx`);
  const pairs = [...how.matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)];
  assert.equal(pairs.length, 16, "7 plain answers and 9 chain details");
  for (const f of PANELS) for (const m of read(f).matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)) pairs.push(m);
  assert.ok(pairs.length > 28, `${pairs.length} How items in all`);
  for (const m of pairs) texts.push(m[1], m[2]);
  for (const t of ["How the burn works", "Chain details", "Why TAO is burning", "Jesus Martinez · 1:18", "Watch on X", "Pool tax", "Of TAO burned"]) {
    assert.ok(how.includes(`>${t}<`) || read(`${COMP}VideoPanel.tsx`).includes(t), t);
    texts.push(t);
  }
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

// ---------- Dec 18, 2026, Jesus: "how do these numbers work on the burn site is kinda overlapping on text. doens't look
// easy to understand / can u simplify? so ppl can understand, include a video to my explanation?"

test("How the burn works: plain answers first, the chain's names only in the nested Chain details, both closed", () => {
  const src = read(`${COMP}HowBurns.tsx`);
  // the module is TSX: its two lists are read from the source
  const list = (name) => {
    const at = src.indexOf(`export const ${name}: HowItem[] = [`);
    assert.ok(at >= 0, name);
    const body = src.slice(at, src.indexOf("\n];\n", at));
    return [...body.matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)].map((m) => ({ term: m[1], text: m[2] }));
  };
  const plain = list("HOW");
  const chain = list("CHAIN");
  assert.equal(plain.length, 7);
  assert.equal(chain.length, 9);
  // the plain answers: no storage name, no unit only the chain uses, no code; each a short question and 1 to 3 sentences
  for (const { term, text } of plain) {
    assert.doesNotMatch(`${term} ${text}`, /`|\brao\b|\bbps\b|SubtensorModule|TotalTao|SubnetTAO|SubnetAlphaIn|PoolLiquidityTaxBps|AlphaAssets|AlphaBurned|AlphaRecycled|RemovalMode|TotalIssuance/, term);
    assert.ok(term.length <= 40, `${term}: a short question`);
    const sentences = text.split(/(?<=[.?!])\s+(?=[\u201cA-Z])/).length;
    assert.ok(sentences >= 1 && sentences <= 3, `${term}: ${sentences} sentences`);
  }
  // Jesus's bathtub, in plain words
  const why = plain.find((h) => h.term === "Why is there a pool tax?");
  assert.ok(why && /bathtub/.test(why.text) && /faucet/.test(why.text) && /drain/.test(why.text) && /burned/.test(why.text));
  // the chain details keep the precise notes, each name as code
  const all = chain.map((h) => h.text).join(" ");
  for (const name of ["SubtensorModule.TotalTaoBurned", "RemovalMode", "TotalTaoRecycled", "PoolLiquidityTaxBps", "SubnetTAO", "AlphaAssets.AlphaBurned", "AlphaRecycled", "SubtensorModule.TotalIssuance"]) {
    assert.ok(all.includes(`\`${name}\``), name);
  }
  for (const fact of ["1,000,000 rao", "1,800 is 18% a year", "44 rao", "8,283,784", "9,737,441", "9,737,501", "7,200 blocks"]) assert.ok(all.includes(fact), fact);
  // the claims the page makes in neither list: no first hour figures (not read by the page), no cadence, no dash
  for (const { term, text } of [...plain, ...chain]) {
    assert.doesNotMatch(`${term} ${text}`, /first hour|\b150\b|\b44 TAO\b/i, term);
    assert.doesNotMatch(`${term} ${text}`, /[\u2013\u2014\u200B-\u200D\u2060\uFEFF]/, term);
  }
  // both disclosures closed, the nested one inside the first; never the hub's .how grid
  assert.match(src, /<details className="bs-how">\s*<summary>How the burn works<\/summary>/);
  assert.match(src, /<details className="bs-chain">\s*<summary>Chain details<\/summary>/);
  assert.ok(src.indexOf('className="bs-chain"') > src.indexOf('className="bs-how"'));
  for (const [tag] of src.matchAll(/<details\b[^>]*>/g)) assert.doesNotMatch(tag, /\bopen\b/, tag);
  assert.doesNotMatch(src, /className="(?:[^"]*\s)?how(?:\s[^"]*)?"/, "not the hub's .how");
  // one readable column, and the code names wrap
  const css = stripCss(read(`${COMP}burns.css`));
  assert.match(css, /\.bs-how-in \{ max-width: 68ch;/);
  assert.doesNotMatch(css, /\.bs-how[^{]*\{[^}]*grid-template-columns/, "no columns in the How");
  assert.match(css, /\.bs-how code \{[^}]*font: 500 \.9em\/1 var\(--swarm-font-mono\);[^}]*overflow-wrap: anywhere;/);
});

test("the video panel: the browser's own player, our own file, nothing loaded before play, no autoplay", () => {
  const src = read(`${COMP}VideoPanel.tsx`);
  const tags = [...src.matchAll(/<video\b[\s\S]*?\/>/g)].map((m) => m[0]);
  assert.equal(tags.length, 1, "one video");
  const v = tags[0];
  for (const attr of [/\bcontrols\b/, /\bplaysInline\b/, /\bpreload="none"/, /\bposter=\{VIDEO_POSTER\}/, /\bsrc=\{VIDEO_SRC\}/, /\bwidth=\{1280\}/, /\bheight=\{720\}/]) assert.match(v, attr);
  assert.match(v, /aria-label="Jesus Martinez explains Bittensor's pool tax with a bathtub"/);
  assert.doesNotMatch(v, /autoPlay|autoplay|\bloop\b|\bmuted\b/i);
  assert.doesNotMatch(src, /\.play\(|autoPlay|<iframe|<script|<source\b/i);
  assert.match(src, /export const VIDEO_SRC = "\/brand\/swarm\/video\/tao-pool-tax-bathtub\.mp4";/);
  assert.match(src, /export const VIDEO_POSTER = "\/brand\/swarm\/video\/tao-pool-tax-bathtub-poster\.webp";/);
  // the post on X: one plain link in a new tab, never a load
  assert.match(src, /export const VIDEO_POST = "https:\/\/x\.com\/JesusMartinez\/status\/2133342010111082552";/);
  assert.match(src, /<a className="btn-out bv-x" href=\{VIDEO_POST\} target="_blank" rel="noopener">/);
  // the first panel under the fire
  const client = read(`${COMP}BurnsClient.tsx`);
  assert.match(client, /<Hero \/>\s*<div className="bs-wrap">\s*<div className="bs-grid">\s*<VideoPanel \/>\s*<Ledger \/>/);
  // no gold in the panel, its player or its link
  const css = stripCss(read(`${COMP}burns.css`));
  const block = css.slice(css.indexOf(".bs-vid {"), css.indexOf(".lg {"));
  assert.ok(block.length > 200);
  assert.doesNotMatch(block, /gold|#F5C542|#D99A1E/i);
  assert.doesNotMatch(stripJs(src), /gold/i);
});

test("the video files: an mp4 under 12 MB with its moov before its mdat, and a 1280 by 720 WebP poster", () => {
  const mp4 = readFileSync(new URL("public/brand/swarm/video/tao-pool-tax-bathtub.mp4", root));
  assert.ok(mp4.length > 1_000_000 && mp4.length < 12 * 1024 * 1024, `${mp4.length} B`);
  const boxes = [];
  for (let i = 0; i + 8 <= mp4.length; ) {
    let size = mp4.readUInt32BE(i);
    const type = mp4.toString("latin1", i + 4, i + 8);
    if (size === 1) size = Number(mp4.readBigUInt64BE(i + 8));
    if (size === 0) size = mp4.length - i;
    assert.ok(size >= 8, `box ${type} at ${i}`);
    boxes.push(type);
    i += size;
  }
  assert.equal(boxes[0], "ftyp");
  assert.ok(boxes.includes("moov") && boxes.includes("mdat"), boxes.join(" "));
  assert.ok(boxes.indexOf("moov") < boxes.indexOf("mdat"), `moov first for a quick start: ${boxes.join(" ")}`);
  const webp = readFileSync(new URL("public/brand/swarm/video/tao-pool-tax-bathtub-poster.webp", root));
  assert.equal(webp.toString("ascii", 0, 4), "RIFF");
  assert.equal(webp.toString("ascii", 8, 12), "WEBP");
  assert.ok(webp.length < 100_000, `${webp.length} B`);
  // VP8 (lossy): the frame's size at bytes 26 to 29, 14 bits each
  assert.equal(webp.toString("ascii", 12, 16), "VP8 ");
  assert.equal(webp.readUInt16LE(26) & 0x3fff, 1280);
  assert.equal(webp.readUInt16LE(28) & 0x3fff, 720);
});

test("no burns file loads anything from X: no x.com, twitter.com or twimg.com but the one link, no frame, no outside script", () => {
  const all = [...TSX, `${BURNS}page.tsx`, ...files(COMP, /\.css$/)];
  const hits = [];
  for (const f of all) for (const m of read(f).matchAll(/(?:https?:)?\/\/(?:[a-z0-9-]+\.)*(?:x|twitter|twimg)\.com\b[^"'\s)]*/gi)) hits.push(`${f}: ${m[0]}`);
  assert.deepEqual(hits, [`${COMP}VideoPanel.tsx: https://x.com/JesusMartinez/status/2133342010111082552`]);
  for (const f of all) {
    assert.doesNotMatch(read(f), /<iframe|platform\.twitter|widgets\.js|<script\s+src=/i, f);
  }
});

test("the built burns page: the video tag as the server sends it, and no X host but the link", (t) => {
  const dir = new URL(".next/server/app/swarm/", root);
  let html;
  try {
    html = readFileSync(new URL("burns.html", dir), "utf8");
  } catch {
    t.skip("no build output (.next/server/app/swarm/burns.html): run npm run build first");
    return;
  }
  const tags = [...html.matchAll(/<video\b[^>]*>/g)].map((m) => m[0]);
  assert.equal(tags.length, 1, "one video");
  const v = tags[0];
  for (const attr of [/ controls=""/, / playsInline=""/i, / preload="none"/, / poster="\/brand\/swarm\/video\/tao-pool-tax-bathtub-poster\.webp"/, / src="\/brand\/swarm\/video\/tao-pool-tax-bathtub\.mp4"/, / width="1280"/, / height="720"/]) {
    assert.match(v, attr, v);
  }
  assert.doesNotMatch(v, /autoplay|loop|muted/i);
  // nothing from X is loaded: no src, poster, srcset or link element points there, and the one anchor is the post (the
  // JSON-LD's sameAs names Jesus's profile, from the pitch's structured data: a name, not a load)
  const X = String.raw`(?:\b(?:x|twitter)\.com|twimg\.com)`;
  assert.doesNotMatch(html, new RegExp(String.raw`\b(?:src|srcset|poster|data|action)=["'][^"']*${X}`, "i"));
  assert.doesNotMatch(html, new RegExp(String.raw`<link\b[^>]*${X}`, "i"));
  const anchors = [...html.matchAll(new RegExp(String.raw`<a\b[^>]*href="([^"]*${X}[^"]*)"`, "gi"))].map((m) => m[1]);
  assert.deepEqual(anchors, ["https://x.com/JesusMartinez/status/2133342010111082552"]);
  assert.doesNotMatch(html, /<iframe|twimg|platform\.twitter/i);
  // both disclosures closed in the HTML
  for (const [tag] of html.matchAll(/<details\b[^>]*class="bs-(?:how|chain)"[^>]*>/g)) assert.doesNotMatch(tag, /\bopen\b/, tag);
  assert.equal((html.match(/<details\b[^>]*class="bs-(?:how|chain)"/g) || []).length, 2);
});

// The burns page's designed page (joinswarm.ai/burns, Dec 17, 2026, Build C): its title and description, the share
// card, the words it never uses, the τ glyph's face, the colours that stay clear of the logo's gold, at most 5 tiles a
// panel, and the "Live" pill that only the browser shows. The sources are read as text, like the hub's other guards.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { POOL_TAX_RATES } from "../lib/hub/subnetFlows.ts";
import { POOL_TAX_REMOVAL_MODE } from "../lib/hub/poolBurn.ts";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const BURNS = "app/(swarm)/swarm/burns/";
const COMP = `${BURNS}_components/`;
const files = (dir, re) =>
  readdirSync(new URL(dir, root))
    .filter((f) => re.test(f))
    .map((f) => dir + f);
const TSX = files(COMP, /\.tsx?$/);
// the seven panels in page order (Dec 28, 2026: Pools gaining or losing is the new one; Dec 22, 2026: they were eight; the pool tax's facts moved into Where it comes from, and
// the subnets' two lists into one panel with a switch), and AlphaBurned.tsx, that panel's second list
const PANELS = ["VideoPanel", "BurnRate", "ByDay", "BySubnet", "PoolGain", "Sources", "Ledger"].map((n) => `${COMP}${n}.tsx`);
const PARTS = [...PANELS, `${COMP}AlphaBurned.tsx`];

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

/**
 * What a TSX file shows: its JSX text and the string values of the attributes that are text on the page (Tile's k, u,
 * s and chip), read from the source with TypeScript's parser, so a renamed label is checked as written.
 */
async function shownText(file, attrs = ["k", "u", "s", "chip"]) {
  const { default: ts } = await import("typescript");
  const sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out = [];
  const visit = (n) => {
    if (ts.isJsxText(n) && n.text.trim()) out.push(n.text.trim().replace(/\s+/g, " "));
    else if (ts.isJsxAttribute(n) && attrs.includes(n.name.getText(sf)) && n.initializer && ts.isStringLiteral(n.initializer)) out.push(n.initializer.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The How lists in HowBurns.tsx (TSX, so read from the source): each item's term, text and optional link. */
function howList(name) {
  const src = read(`${COMP}HowBurns.tsx`);
  const at = src.indexOf(`export const ${name}: HowItem[] = [`);
  assert.ok(at >= 0, name);
  const body = src.slice(at, src.indexOf("\n];\n", at));
  const re = /term: "([^"]+)",\s*text: "([^"]+)",(?:\s*\/\/[^\n]*)?(?:\s*link: \{ href: "([^"]+)", text: "([^"]+)" \},)?/g;
  const items = [...body.matchAll(re)].map((m) => ({ term: m[1], text: m[2], link: m[3] ? { href: m[3], text: m[4] } : null }));
  assert.equal(items.length, (body.match(/\bterm: /g) || []).length, `${name}: every item read`);
  return items;
}
/** Sentences, split where a sentence ends and the next starts with a capital, a digit or an opening quote. */
const sentences = (text) => text.split(/(?<=[.?!])\s+(?=[\u201c\u2018"'A-Z0-9])/);

// The pool liquidity tax's rates the How's static text was written for (Dec 18, 2026): one distinct rate, 1,800 bps,
// that is "18% a year". The rate guard below checks them against POOL_TAX_RATES.
const COPY_RATES = 1;
const COPY_BPS = 1800;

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
    "Free Bittensor burn tracker: how much TAO has been burned since the v508 upgrade, the burn rate, the pool liquidity tax by subnet and alpha burned.",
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

test("the h1, the panel titles and the How text hold no cadence word, no banned word and no dash", async () => {
  const hero = read(`${COMP}Hero.tsx`);
  const h1 = /<h1 className="bh-h1" id="burns-h1">\s*([^<]+?)\s*<\/h1>/.exec(hero);
  assert.ok(h1, "the h1");
  assert.equal(h1[1], "TAO Burned on Bittensor");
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
  assert.equal(pairs.length, 18, "9 plain answers and 9 chain details");
  for (const f of PARTS) for (const m of read(f).matchAll(/term: "([^"]+)",\s*text: "([^"]+)"/g)) pairs.push(m);
  assert.ok(pairs.length > 28, `${pairs.length} How items in all`);
  for (const m of pairs) texts.push(m[1], m[2]);
  for (const h of [...howList("HOW"), ...howList("CHAIN")]) if (h.link) texts.push(h.link.text);
  // what the video panel and the How show, read from their sources (JSX text and the tiles' labels)
  const shown = [...(await shownText(`${COMP}VideoPanel.tsx`)), ...(await shownText(`${COMP}HowBurns.tsx`))];
  for (const t of ["How the TAO burn works", "Chain details", "Why TAO is burning", "Jesus Martinez · 1:17", "Watch on X"]) {
    assert.ok(shown.includes(t), t);
  }
  texts.push(...shown);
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
  for (const f of PARTS) {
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

test("one typeface pair on every Swarm page (Jesus, Dec 28: \"Yes, new font everywhere\"), with a τ and a short hyphen of their own", () => {
  const css = stripCss(read("app/(swarm)/swarm.css"));
  const pitch = read("public/swarm-site/fonts.css");
  assert.match(css, /--swarm-font-display: "Bricolage Grotesque", "Bricolage Fallback",/);
  assert.match(css, /--swarm-font-body: "Host Grotesk", "Host Fallback",/);
  // neither has a τ: JetBrains Mono's greek file fills it in, for that one character only
  for (const family of ["Host Grotesk", "Bricolage Grotesque"]) {
    const tau = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]).filter((f) => f.includes(`"${family}"`) && f.includes("jetbrains-mono-greek.woff2"));
    assert.equal(tau.length, 1, family);
    assert.match(tau[0], /unicode-range: U\+03C4;/);
  }
  // Host Grotesk's own hyphen is as long as a dash: the short one is declared after it, so it wins (here and on /join)
  for (const text of [css, pitch]) assert.ok(text.indexOf("hyphen.woff2") > text.indexOf("host-grotesk-latin.woff2") && text.includes("unicode-range:U+002D}"));
  for (const f of ["jetbrains-mono-greek", "hyphen", "host-grotesk-latin", "bricolage-grotesque-latin"]) assert.ok(statSync(new URL(`public/swarm-site/fonts/${f}.woff2`, root)).size > 0, f);
  // no page draws in the old pair, the join page and the drawn pictures included
  for (const f of ["app/(swarm)/layout.tsx", "public/swarm-site/index.html", "public/swarm-site/core-glow.css", "public/swarm-site/legal.css", "public/swarm-site/fonts.css", "public/swarm-site/swarm-tokens.css", "public/swarm/tier-list/engine.js", "app/(swarm)/swarm/smart/_components/smartCard.ts", "app/(swarm)/swarm/smart/_components/SmartCurve.tsx", "app/(swarm)/swarm/api/hub/shareCard.tsx"])
    assert.doesNotMatch(read(f), /Unbounded|Hanken|unbounded-|hanken-/, f);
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
  assert.match(src, /const entries: Entry\[\] = \[\{ path: "\/" \}, \{ path: "\/bittensor" \}, \{ path: "\/hub" \}, \{ path: "\/whales" \}, \{ path: "\/terminal" \}, \{ path: "\/trending" \}, \{ path: "\/portfolio" \}, \{ path: "\/crypto" \}, \{ path: "\/burns" \}, \{ path: "\/gamma" \}, \{ path: "\/venice" \}, \.\.\.\(smartOpen \? \[\{ path: "\/smart" \}\] : \[\]\), \{ path: "\/tierlist" \}, \{ path: "\/subnets" \}, \{ path: "\/subnets\/scores" \}, \.\.\.storyPaths\(\)\.map\(\(path\) => \(\{ path \}\)\), \.\.\.pages/);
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
  for (const f of [...PARTS, `${COMP}Hero.tsx`]) assert.doesNotMatch(read(f), /btn-gold|--swarm-gold/, f);
});

// ---------- Dec 18, 2026, Jesus: "how do these numbers work on the burn site is kinda overlapping on text. doens't look
// easy to understand / can u simplify? so ppl can understand, include a video to my explanation?"

test("How the TAO burn works: plain answers first, the chain's names only in the nested Chain details, both closed", () => {
  const src = read(`${COMP}HowBurns.tsx`);
  const plain = howList("HOW");
  const chain = howList("CHAIN");
  assert.equal(plain.length, 9);
  assert.equal(chain.length, 9);
  // the plain answers: no storage name, no unit only the chain uses, no code; each a short question and at most 3 short
  // sentences (its link counted as one), none over 25 words (Dec 18 reviews: a 45 word sentence was too long)
  for (const { term, text, link } of plain) {
    assert.doesNotMatch(`${term} ${text}`, /`|\brao\b|\bbps\b|SubtensorModule|TotalTao|SubnetTAO|SubnetAlphaIn|PoolLiquidityTaxBps|AlphaAssets|AlphaBurned|AlphaRecycled|RemovalMode|TotalIssuance/, term);
    assert.ok(term.length <= 40, `${term}: a short question`);
    assert.ok(term.endsWith("?"), `${term}: a question`);
    const parts = sentences(text);
    const n = parts.length + (link ? 1 : 0);
    assert.ok(n >= 1 && n <= 3, `${term}: ${n} sentences`);
    for (const p of [...parts, ...(link ? [link.text] : [])]) {
      const words = p.split(/\s+/).filter(Boolean).length;
      assert.ok(words <= 25, `${term}: a ${words} word sentence: ${p}`);
    }
  }
  // Jesus's bathtub first, in plain words, as he said it ("can still fill up"), with a link up to his video
  const why = plain[0];
  assert.equal(why.term, "Why is Bittensor burning TAO?");
  assert.ok(/bathtub/.test(why.text) && /faucet/.test(why.text) && /drain/.test(why.text) && /burned/.test(why.text), why.text);
  assert.deepEqual(why.link, { href: "#burns-video", text: "Jesus explains it in the video at the top" });
  assert.match(read(`${COMP}VideoPanel.tsx`), /<section className="panel bs-vid" id="burns-video" aria-labelledby="burns-vid">/);
  assert.ok(plain.some((h) => /can still fill up/.test(h.text)));
  assert.ok(!plain.some((h) => /keeps filling/.test(h.text)));
  // the registration readers mean: a miner or validator on a subnet other than root
  assert.ok(plain.some((h) => /register a miner or validator on a subnet other than root/.test(h.text)));
  // the chain details keep the precise notes, each name as code
  const all = chain.map((h) => h.text).join(" ");
  for (const name of ["SubtensorModule.TotalTaoBurned", "RemovalMode", "TotalTaoRecycled", "PoolLiquidityTaxBps", "SubnetTAO", "AlphaAssets.AlphaBurned", "AlphaRecycled", "SubtensorModule.TotalIssuance"]) {
    assert.ok(all.includes(`\`${name}\``), name);
  }
  for (const fact of ["1,000,000 rao", `${COPY_BPS.toLocaleString("en-US")} is ${COPY_BPS / 100}% a year`, "44 rao", "8,283,784", "9,737,441", "9,737,501", "7,200 blocks"]) assert.ok(all.includes(fact), fact);
  // the claims the page makes in neither list: no first hour figures (not read by the page), no cadence, no dash
  for (const { term, text, link } of [...plain, ...chain]) {
    const t = `${term} ${text} ${link ? link.text : ""}`;
    assert.doesNotMatch(t, /first hour|\b150\b|\b44 TAO\b/i, term);
    assert.doesNotMatch(t, /[\u2013\u2014\u200B-\u200D\u2060\uFEFF]/, term);
  }
  // both disclosures closed, the nested one inside the first; never the hub's .how grid
  assert.match(src, /<details className="bs-how">\s*<summary>How the TAO burn works<\/summary>/);
  assert.match(src, /<details className="bs-chain">\s*<summary>Chain details<\/summary>/);
  assert.ok(src.indexOf('className="bs-chain"') > src.indexOf('className="bs-how"'));
  for (const [tag] of src.matchAll(/<details\b[^>]*>/g)) assert.doesNotMatch(tag, /\bopen\b/, tag);
  assert.doesNotMatch(src, /className="(?:[^"]*\s)?how(?:\s[^"]*)?"/, "not the hub's .how");
  // one readable column: no rule for the How or its Chain details sets columns (a grid's or a multi-column's), and the
  // code names wrap (never nowrap, which brought back the old run-over)
  const css = stripCss(read(`${COMP}burns.css`));
  assert.match(css, /\.bs-how-in \{ max-width: 68ch;/);
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /\.bs-(?:how|chain)\b/.test(m[1]));
  assert.ok(rules.length >= 10, `${rules.length} How rules`);
  for (const [, sel, body] of rules) {
    assert.doesNotMatch(body, /grid-template-columns|(?:^|[\s;])columns\s*:|column-count|column-width/, `${sel.trim()}: columns`);
    assert.doesNotMatch(body, /white-space:\s*(?:nowrap|pre)\b/, `${sel.trim()}: nowrap`);
  }
  assert.match(css, /\.bs-how code \{[^}]*font: 500 \.9em\/1 var\(--swarm-font-mono\);[^}]*overflow-wrap: anywhere;/);
});

// ---------- Dec 18, 2026, SEO wording: the How states the pool liquidity tax's rate as static text ("18% a year", and
// "1,800 is 18% a year" in Chain details), so it is checked against the chain's rate table below. It does not watch the
// chain: when root sets a new rate, the seed script's poolTaxCanary flags it and refuses to run until the row is added;
// once that row lands in POOL_TAX_RATES (lib/hub/subnetFlows.ts), the test fails until HowBurns.tsx says the new rate and
// the pins (COPY_RATES and COPY_BPS, at the top of this file) move with it. The description names no rate at all.

test("every rate the How states is POOL_TAX_RATES's rate now, and the description names none", () => {
  const distinct = new Set(POOL_TAX_RATES.map((r) => r.bps)).size;
  const latest = POOL_TAX_RATES.reduce((a, r) => (r.setAt > a.setAt ? r : a)).bps;
  const fix = "update the rate in HowBurns.tsx (HOW and CHAIN), then COPY_RATES and COPY_BPS at the top of this file";
  assert.equal(distinct, COPY_RATES, `POOL_TAX_RATES holds ${distinct} distinct rates, the How was written for ${COPY_RATES}: ${fix}`);
  assert.equal(latest, COPY_BPS, `POOL_TAX_RATES's rate now is ${latest} bps, the How was written for ${COPY_BPS}: ${fix}`);
  const pct = latest / 100;
  const said = (items) => items.map((h) => [h.term, h.text, h.link ? h.link.text : ""].join(" ")).join("\n");
  const plain = said(howList("HOW"));
  const chain = said(howList("CHAIN"));
  const yearly = (text) => [...text.matchAll(/(\d+(?:\.\d+)?)% a year/g)];
  // each list states the rate at least once (so a reworded rate never slips past), and every statement is the rate now
  assert.ok(yearly(plain).length >= 1, "the plain answers state the rate");
  assert.ok(yearly(chain).length >= 1, "Chain details state the rate");
  for (const m of [...yearly(plain), ...yearly(chain)]) assert.equal(Number(m[1]), pct, `"${m[0]}" is not ${pct}% a year`);
  // and no other percent at all, in any form ("19 percent a year", "19% yearly", "(19% a yr)"): every percent in either
  // list is the rate written as "N% a year". A percent that is not the rate (100%, say) means widening this check first.
  const anyPct = (text) => [...text.matchAll(/\d+(?:[.,]\d+)?\s*(?:%|per\s*cent\b)/gi)];
  assert.equal(anyPct(plain).length, yearly(plain).length, `a percent in the plain answers that is not "N% a year": ${anyPct(plain).map((m) => m[0]).join(", ")}`);
  assert.equal(anyPct(chain).length, yearly(chain).length, `a percent in Chain details that is not "N% a year": ${anyPct(chain).map((m) => m[0]).join(", ")}`);
  // the basis points with their percent: "1,800 is 18% a year"
  const bpsForms = [...`${plain}\n${chain}`.matchAll(/(\d{1,3}(?:,\d{3})+|\d+) is (\d+(?:\.\d+)?)% a year/g)];
  assert.ok(bpsForms.length >= 1, "Chain details give the basis points");
  for (const m of bpsForms) {
    assert.equal(Number(m[1].replace(/,/g, "")), latest, `"${m[0]}": ${latest} bps`);
    assert.equal(Number(m[2]), pct, `"${m[0]}": ${pct}%`);
  }
  // the page's description (and its title) carry no rate, so they never go stale when root changes the tax
  assert.doesNotMatch(constant("DESCRIPTION"), /%/);
  assert.doesNotMatch(constant("TITLE"), /%/);
});

// The 21 million answer is true only while RemovalMode is Burn: Burn destroys TAO without lowering TotalIssuance, so the
// schedule counts burned TAO as issued; Recycle would lower TotalIssuance too, so that TAO would not count as issued
// (HUB-NOTES.md "RemovalMode and the supply line"). The seed script's poolTaxCanary refuses to run when the chain's mode
// differs from POOL_TAX_REMOVAL_MODE; this ties that constant to the answer, so a switch fails here until it is revisited.
test("the 21 million answer holds only in Burn mode: POOL_TAX_REMOVAL_MODE is still Burn", () => {
  const issued = howList("HOW").filter((h) => /21 million|counts as issued/.test(h.text));
  assert.equal(issued.length, 1, "one plain answer says burned TAO counts as issued");
  assert.equal(issued[0].term, "Is max supply now below 21 million?");
  assert.match(issued[0].text, /^Burned TAO still counts as issued, so the chain never mints it again/);
  assert.equal(
    POOL_TAX_REMOVAL_MODE,
    "Burn",
    `lib/hub/poolBurn.ts POOL_TAX_REMOVAL_MODE is ${POOL_TAX_REMOVAL_MODE}: outside Burn mode burned TAO no longer counts as issued, so revisit "Is max supply now below 21 million?" in HowBurns.tsx (and supply.ts burnHow), then this pin`,
  );
});

test("the video panel: the browser's own player, our own file, nothing loaded before play, no autoplay", async () => {
  const src = read(`${COMP}VideoPanel.tsx`);
  const tags = [...src.matchAll(/<video\b[\s\S]*?\/>/g)].map((m) => m[0]);
  assert.equal(tags.length, 1, "one video");
  const v = tags[0];
  for (const attr of [/\bcontrols(?=\s|\/|>)/, /\bplaysInline(?=\s|\/|>)/, /\bpreload="none"/, /\bposter=\{VIDEO_POSTER\}/, /\bsrc=\{VIDEO_SRC\}/, /\bwidth=\{1280\}/, /\bheight=\{720\}/]) assert.match(v, attr);
  assert.doesNotMatch(v, /=\{false\}/, "no attribute turned off");
  assert.match(v, /aria-label="Jesus Martinez explains Bittensor's pool tax with a bathtub"/);
  assert.doesNotMatch(v, /autoPlay|autoplay|\bloop\b|\bmuted\b/i);
  assert.doesNotMatch(src, /\.play\(|autoPlay|<iframe|<script|<source\b/i);
  assert.match(src, /export const VIDEO_SRC = "\/brand\/swarm\/video\/tao-pool-tax-bathtub\.mp4";/);
  assert.match(src, /export const VIDEO_POSTER = "\/brand\/swarm\/video\/tao-pool-tax-bathtub-poster\.webp";/);
  // the post on X: one plain link in a new tab, never a load
  assert.match(src, /export const VIDEO_POST = "https:\/\/x\.com\/JesusMartinez\/status\/2133342010111082552";/);
  assert.match(src, /<a className="btn-out bv-x" href=\{VIDEO_POST\} target="_blank" rel="noopener">/);
  // labels and numbers only: no text the panel shows ends a sentence or runs to 6 words (the player's name is its
  // aria-label, not shown text)
  const shown = await shownText(`${COMP}VideoPanel.tsx`);
  assert.deepEqual(shown, ["Why TAO is burning", "Jesus Martinez · 1:17", "Watch on X", "(opens in a new tab)"]);
  for (const t of shown) {
    assert.doesNotMatch(t, /[.!?]$/, `a sentence in the panel: ${t}`);
    assert.ok(t.replace(/[()]/g, "").split(/\s+/).filter(Boolean).length < 6, `too long for a label: ${t}`);
  }
  // no numbers beside the video: the ones that were there are in Where it comes from
  assert.doesNotMatch(src, /<Tile\b|useBurns|"use client"/);
  // the first panel under the fire and its light, then the other six: the rate, the days, the subnets, the pools gaining
  // or losing, the sources, the blocks
  const client = read(`${COMP}BurnsClient.tsx`);
  assert.match(client, /<Hero \/>\s*(?:\{\/\*[^*]*\*\/\}\s*)?<div className="bh-spill" aria-hidden="true" \/>\s*<div className="bs-wrap">\s*<div className="bs-grid">\s*<VideoPanel \/>\s*<BurnRate \/>\s*<ByDay \/>\s*<BySubnet \/>\s*<PoolGain \/>\s*<Sources \/>\s*<Ledger \/>\s*<\/div>/);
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
  // the byline's length is the file's, as the players show it (whole seconds, rounded down: 77.8 s is 1:17)
  const mvhd = mp4.indexOf("mvhd", mp4.indexOf("moov"));
  assert.ok(mvhd > 0, "mvhd");
  const v1 = mp4[mvhd + 4] === 1;
  const scale = mp4.readUInt32BE(mvhd + (v1 ? 24 : 16));
  const dur = v1 ? Number(mp4.readBigUInt64BE(mvhd + 28)) : mp4.readUInt32BE(mvhd + 20);
  const secs = Math.floor(dur / scale);
  assert.ok(secs > 60 && secs < 120, `${dur / scale} s`);
  const len = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  assert.ok(read(`${COMP}VideoPanel.tsx`).includes(`<span>Jesus Martinez · ${len}</span>`), `the byline says ${len}`);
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
  // the page's own files and the lib modules it reads (its data, the chain reads, the price)
  const libs = files("lib/hub/", /^(?:burns[^/]*|poolBurn|sources-burns[^/]*)\.ts$/);
  assert.ok(libs.includes("lib/hub/burns.ts") && libs.includes("lib/hub/burnsPrice.ts") && libs.includes("lib/hub/poolBurn.ts") && libs.includes("lib/hub/sources-burns.ts"), libs.join(" "));
  const all = [...TSX, `${BURNS}page.tsx`, ...files(COMP, /\.css$/), ...libs];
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
  // the post, and his profile among the social links in the phones' two More sheets (TabBar.tsx)
  assert.deepEqual([...new Set(anchors)].sort(), ["https://x.com/JesusMartinez", "https://x.com/JesusMartinez/status/2133342010111082552"]);
  assert.doesNotMatch(html, /<iframe|twimg|platform\.twitter/i);
  // both disclosures closed in the HTML
  for (const [tag] of html.matchAll(/<details\b[^>]*class="bs-(?:how|chain)"[^>]*>/g)) assert.doesNotMatch(tag, /\bopen\b/, tag);
  assert.equal((html.match(/<details\b[^>]*class="bs-(?:how|chain)"/g) || []).length, 2);
  // the bathtub answer's link lands on the video panel
  assert.match(html, /<section class="panel bs-vid" id="burns-video" aria-labelledby="burns-vid">/);
  assert.match(html, /<a href="#burns-video">Jesus explains it in the video at the top<\/a>/);
});

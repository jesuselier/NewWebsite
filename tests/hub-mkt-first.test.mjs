// The hub's order (Jesus, Dec 28, 2026: "Priority should be on subnets and providing value there"; the crypto heatmap: "U can
// also throw that near the bottom"): since Dec 31, 2026 it is the Terminal's Analytics side, and Where the money is moving is
// its first panel (the Subnet screener was until then; it is the Subnets page's table now), the Crypto market section (the crypto heatmap with US macro in it) comes after The Attention
// Cycle, Exchanges I use last. From Dec 17 to 28 the crypto heatmap was first. The panels inside the Bittensor parts:
// tests/hub-bt-order.test.mjs (design-lab/landing/HUB-NOTES.md, "Dec 28, 2026").
import test from "node:test";
import assert from "node:assert/strict";
import { PARTS, PANEL_OF, PART_OF, partsScript } from "../lib/hub/hubParts.ts";
import { readFileSync } from "node:fs";
import { NO_HUB, builtHub } from "./built-hub.mjs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const C = `${HUB}_components/`;
const sentiment = read(`${C}SentimentSection.tsx`);
const page = read(`${HUB}HubPage.tsx`);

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

test("Crypto market: the crypto heatmap alone, stamped with its own marks", () => {
  const sec = once(sentiment, '<Section id="sentiment" part="market" title="Crypto market" updated={at} live="marks">', "the section");
  const hm = once(sentiment, "<MarketHeatmap marks={marks} renderedAt={renderedAt} />", "the crypto heatmap");
  const end = once(sentiment, "</Section>", "the section's end");
  assert.ok(sec < hm && hm < end);
  assert.ok(!/<PanelShell\b|<MacroTable\b/.test(sentiment), "Trending is with the subnets, the macro table in the heatmap's panel");
  // the stamp shows when the heatmap does (marks read and at least one coin), and is said once
  assert.match(sentiment, /const at = marks\.ok && marketCoins\(marks\.data\.coins\)\.length \? marks\.asOf : null;/);
  const mh = read(`${C}MarketHeatmap.tsx`);
  assert.match(mh, /\bid="crypto-heatmap"/);
  assert.ok(!/LiveClock/.test(mh), "no second clock in the panel under it");
  assert.match(mh, /asOf=\{m && coins\.length \? m\.asOf : null\}/);
  assert.match(mh, /const coins = m \? marketCoins\(m\.data\.coins\) : \[\];/);
});

test("the page: the h1, the parts' own line, the subnets and TAO, then The Attention Cycle, Crypto market and Exchanges", () => {
  const h1 = once(page, '<h1 className="sr-only">Bittensor Analytics</h1>', "the h1");
  const bt = once(page, /<BittensorSection\s/, "Bittensor");
  const at = [h1, bt, once(page, "<AttentionSection />", "Attention"), once(page, /<SentimentSection\s/, "Crypto market"), once(page, "<ExchangesSection />", "Exchanges"), once(page, "<Footer links={links} />", "the footer")];
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  // only one line between the h1 and the subnets: the parts' switch, the part's panels and the Updated stamp, the chain's
  assert.match(page.slice(h1, bt), /^<h1 [^>]*>[^<]*<\/h1>\s*<div className="ab">\s*<PartSwitch \/>\s*<PartPanels \/>\s*\{updated\}\s*<\/div>\s*$/);
  assert.match(page, /const updated = <Updated at=\{bittensor\.ok \? bittensor\.asOf : /);
  // the stored view's mark and the part on screen are set before the panels: by the Terminal's layout, over both its sides
  const desk = read("app/(swarm)/swarm/terminal/_views/DeskView.tsx");
  assert.ok(desk.indexOf("${heatViewScript()};${partsScript()}") > 0 && desk.indexOf("${heatViewScript()};${partsScript()}") < desk.indexOf("{children}"));
});

test("the parts (Jesus, Dec 28, 2026: \"On mobile I should have tabs segmented\"; Dec 29: \"bittensor hub needs to be segmented\"): three, each anchor in one; the script shows the part a link is in, and of it the one panel it is about", () => {
  assert.deepEqual(PARTS.map((p) => [p.key, p.label, p.panels.length]), [["subnets", "Subnets", 8], ["tao", "TAO", 4], ["market", "Market", 4]]);
  const ids = PARTS.flatMap((p) => p.panels.map((x) => x.id));
  assert.equal(new Set(ids).size, ids.length, "no panel twice");
  for (const p of PARTS) for (const x of p.panels) assert.equal(PART_OF[x.id], p.key);
  // the script run as a browser runs it: the address's part first, then a tapped link's, a switch never animated
  const run = (hash) => {
    const on = {};
    const html = { dataset: {}, style: {} };
    const seen = [];
    const document = { documentElement: html, getElementById: (id) => ({ scrollIntoView: () => seen.push(id) }) };
    const location = { hash };
    new Function("document", "location", "addEventListener", "setTimeout", partsScript())(document, location, (k, f) => (on[k] = f), () => {});
    return { html, on, location, seen };
  };
  assert.equal(run("").html.dataset.seg, "subnets");
  assert.equal(run("#nothing-here").html.dataset.seg, "subnets");
  for (const [hash, part] of [["#bittensor", "tao"], ["#staking", "tao"], ["#taoperp", "tao"], ["#sentiment", "market"], ["#exchanges", "market"], ["#sentiment-btc", "subnets"], ["#screener", "subnets"], ["#trending", "subnets"], ["#rotation", "subnets"]]) assert.equal(run(hash).html.dataset.seg, part, hash);
  // the panel: a part's own link shows its first one, an old link the one it became
  for (const [hash, panel] of [["", "rotation"], ["#top", "rotation"], ["#screener", "rotation"], ["#trending", "rotation"], ["#bittensor", "tao"], ["#staking", "staking"], ["#ac-law", "attention"], ["#sentiment", "crypto-heatmap"], ["#sentiment-btc", "rotation"], ["#us-macro", "us-macro"], ["#nothing-here", "rotation"]]) assert.equal(run(hash).html.dataset.panel, panel, hash);
  for (const [id, panel] of Object.entries(PANEL_OF)) assert.ok(ids.includes(panel), id);
  const p = run("");
  const tap = (href) => p.on.click({ target: { closest: () => ({ getAttribute: () => href }) } });
  tap("#dca");
  assert.equal(p.html.dataset.seg, "tao");
  assert.equal(p.html.style.scrollBehavior, "auto", "the jump into another part is not animated");
  tap("#top");
  assert.equal(p.html.dataset.seg, "subnets", "the switch's first link");
  p.on.click({ target: { closest: () => null } });
  // back and forward: the part follows the address, and the panel is scrolled to once it shows
  p.location.hash = "#us-macro";
  p.on.hashchange();
  assert.equal(p.html.dataset.seg, "market");
  assert.deepEqual(p.seen, ["us-macro"]);
  p.location.hash = "";
  p.on.hashchange();
  assert.deepEqual([p.html.dataset.panel, p.seen.at(-1)], ["rotation", "top"], "back to where the page began");
  // without JavaScript nothing is hidden: every rule that hides a part needs the mark the script sets
  const css = read(`${HUB}parts.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  for (const k of ["subnets", "tao", "market"]) assert.ok(css.includes(`html[data-seg="${k}"] :is(.main, .ab) > [data-part]:not([data-part="${k}"])`), k);
  assert.ok(!/(?<!html\[data-seg="\w+"\]) (?:\.main|:is\(\.main, \.ab\)) > \[data-part\]/.test(css));
  // one panel at a time, on every screen: every panel has the rule that leaves it alone there, outside any width's own rules
  const phone = css.slice(css.indexOf('html[data-seg="subnets"] :is(.main, .ab)'), css.indexOf("@media (min-width: 1024px) {\n  .ab {"));
  assert.ok(phone.length > 1_000 && !phone.includes("@media"));
  for (const id of ids) {
    if (["attention", "crypto-heatmap", "us-macro"].includes(id)) assert.match(phone, new RegExp(`html(:is\\([^)]*)?\\[data-panel="${id}"\\][^{]*#exchanges\\)`), id);
    else assert.ok(id === "exchanges" ? phone.includes('html[data-panel="exchanges"] .main :is(#attention, #sentiment)') : phone.includes(`html[data-panel="${id}"] .main .panel:not(#${id})`), id);
  }
  assert.ok(!/(?<!html[^,{}]*)\.panel:not\(#/.test(css), "nothing is hidden without the script");
});

test("the switch and the rows of panels: plain links to the page's own anchors, from the one list", () => {
  const src = read(`${C}Parts.tsx`);
  assert.ok(!/use client/.test(src));
  assert.match(src, /<nav className="ps" aria-label="Parts of the hub">\s*\{PARTS\.map\(\(p, i\) => \(\s*<a key=\{p\.key\} href=\{i \? `#\$\{p\.at\}` : "#top"\} data-part-link=\{p\.key\}>/);
  assert.match(src, /<nav key=\{p\.key\} className="pb" data-part=\{p\.key\} aria-label=\{`\$\{p\.label\} panels`\}>/);
  const css = read(`${HUB}parts.css`).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /\.ps \{ display: flex;[^}]*height: 44px;/);
  assert.match(css, /\.pb \{\s*position: sticky; top: 56px;[^}]*height: 48px;/);
  assert.ok(!/gold|F5C542/i.test(css));
});

test("the built hub (when present): where the money is moving is the first panel, the crypto heatmap near the end, every link on the page", (t) => {
  const dir = builtHub();
  if (!dir) {
    t.skip(NO_HUB);
    return;
  }
  const html = readFileSync(new URL("hub.html", dir), "utf8");
  const main = html.slice(html.indexOf('<main class="main" id="main"'));
  // every panel and section in page order: the list the sidebar and the phones read is the page's own order
  const ids = [...main.matchAll(/<section class="(?:sec|panel)\b[^"]*" id="([^"]+)"/g)].map((m) => m[1]);
  const listed = PARTS.flatMap((p) => p.panels.map((x) => x.id)).filter((id) => ids.includes(id));
  assert.deepEqual(ids.filter((id) => listed.includes(id)), listed);
  assert.deepEqual(ids.slice(0, 3), ["subnets", "rotation", "subnet-heatmap"]);
  assert.deepEqual(ids.slice(-3), ["sentiment", "crypto-heatmap", "exchanges"]);
  // the macro calendar is inside the heatmap's panel, which the browser makes when it is asked for (panelOpen.ts)
  for (const p of PARTS) for (const id of [p.at, ...p.panels.map((x) => x.id)]) assert.equal(html.split(` id="${id}"`).length, id === "us-macro" ? 1 : 2, `#${id} is on the page once`);
  // the outline: the h1, then each part's h2 with its panels' h3s (the finders' own headings are in their closed sheets)
  const heads = [...main.matchAll(/<(h[1-3])\b([^>]*)>/g)].map((m) => [m[1], m[2].match(/\bid="([^"]+)"/)?.[1]].filter(Boolean).join(" ")).filter((x) => !/^h2 _R_/.test(x));
  assert.deepEqual(heads.slice(0, 4), ["h1", "h2 subnets-h", "h3 rotation-t", "h3 subnet-heatmap-t"]);
  // old anchors: the part's script knows the panel that took their place, and no box of theirs is left
  for (const id of ["screener", "trending", "sentiment-btc"]) assert.ok(PANEL_OF[id] && !main.includes(`id="${id}"`), id);
  // the skip link and the script before the page's content; the JSON-LD is the public page's, at the same address
  assert.ok(html.indexOf('<a class="skip" href="#main">') < html.indexOf('<main class="main" id="main"'));
  assert.equal((html.match(/<script type="application\/ld\+json">/g) || []).length, 0);
  assert.ok(!/Sources and method/.test(html));
});

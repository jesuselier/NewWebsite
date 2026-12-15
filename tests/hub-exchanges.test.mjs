// Exchanges I use (Jesus, Dec 15, 2026): the hub's last section, before the Join Swarm CTA. Three of his referral links
// as given, in his order; what he uses each for, a KYC chip and the one offer he gave, as labels; a plain referral
// disclosure under the title, before the table; no gold, no buttons, nothing that touches the CTA's gold hand-off.
// Like the hub's other guards these read the sources (the TSX cannot be loaded by Node's type stripping).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXCHANGES,
  EXCHANGES_SECTION,
  EXCHANGE_COLUMNS,
  EXCHANGE_DEFINITIONS,
  EXCHANGE_DISCLOSURE,
  EXCHANGE_LINK_NOTE,
} from "../lib/hub/exchanges.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const SECTION = `${HUB}_components/ExchangesSection.tsx`;
const CSS = `${HUB}charts-exchanges.css`;
const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;
const stripCss = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
/** A TSX file without its comments: the doc comments may say what the code never does. */
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// The three links exactly as Jesus gave them.
const LINKS = {
  BTCC: "https://keychain.club/jesusmartinez/JMCryptoxBTCC",
  Kalshi: "https://kalshi.com/p/jm",
  Kraken: "https://invite.kraken.com/JDNW/ambhlzdo",
};

test("three rows in Jesus's order, each link exactly as he gave it", () => {
  assert.deepEqual(EXCHANGES.map((x) => x.name), ["BTCC", "Kalshi", "Kraken"]);
  for (const x of EXCHANGES) {
    assert.equal(x.href, LINKS[x.name], x.name);
    assert.equal(new URL(x.href).protocol, "https:");
  }
  assert.deepEqual(
    EXCHANGES.map((x) => [x.name, x.use, x.kyc]),
    [
      ["BTCC", "Copy trading", "No KYC"],
      ["Kalshi", "Prediction markets", "KYC"],
      ["Kraken", "Offramping, main spot holdings", "KYC"],
    ],
  );
  // one offer only, Kalshi's, in Jesus's words with who it is for; the others are empty cells, never n/a or a dash
  assert.deepEqual(
    EXCHANGES.filter((x) => x.offer !== null).map((x) => [x.name, x.offer]),
    [["Kalshi", "New users: trade $25, get $55"]],
  );
  // his BTCC link opens a sign-up (Key, then a BTCC deposit-bonus page), not a lead-trader profile: no row promises
  // that you can copy his trades until he sends that profile
  for (const x of EXCHANGES) assert.ok(!/\b(?:my|his|jesus'?s?) trades\b|copy (?:me|my|him)\b/i.test(x.use), `${x.name}: "${x.use}"`);
  assert.deepEqual([...EXCHANGE_COLUMNS], ["Exchange", "Used for", "KYC", "Offer"], "no rank column");
  assert.deepEqual({ ...EXCHANGES_SECTION }, { id: "exchanges", label: "Exchanges I use" });
});

test("copy: labels of at most 6 words, no dashes, no superlatives or hype, nothing the site rules forbid", () => {
  const shown = [
    EXCHANGES_SECTION.label,
    EXCHANGE_DISCLOSURE,
    ...EXCHANGE_COLUMNS,
    ...EXCHANGES.flatMap((x) => [x.name, x.use, x.kyc, x.offer ?? ""]),
  ].filter(Boolean);
  const banned =
    /#1|\bnumber one\b|\bbest\b|\btop\b|\bleading\b|\bexclusive\b|\bguarantee|\bfree\b|risk.free|locked in|forever|for life|lifetime|coming soon|\bn\/a\b|!/i;
  for (const s of shown) {
    assert.ok(words(s) <= 6, `"${s}" is over 6 words`);
    assert.ok(!/[–—]/.test(s), `"${s}" has an en or em dash`);
    assert.ok(!banned.test(s), `"${s}"`);
  }
  for (const d of EXCHANGE_DEFINITIONS) {
    assert.ok(!/[–—]/.test(d.term + d.text), d.term);
    assert.ok(!banned.test(d.text.replace(/\bn\/a\b/g, "")), d.term);
  }
});

test("the disclosure: plain words that say he may earn, right under the title, before the table, never hidden", () => {
  assert.match(EXCHANGE_DISCLOSURE, /\bearn\b/i);
  assert.ok(!/^(?:referral|affiliate) links?$/i.test(EXCHANGE_DISCLOSURE), "a bare 'referral links' label is not plain enough");
  const tsx = read(SECTION);
  const at = (s) => tsx.indexOf(s);
  assert.match(tsx, /<h2 className="p-title" id=\{`\$\{id\}-h`\}>\s*\{label\}\s*<\/h2>\s*<p className="p-meta xch-dis" id=\{`\$\{id\}-dis`\}>\s*\{EXCHANGE_DISCLOSURE\}\s*<\/p>/);
  assert.ok(at("{EXCHANGE_DISCLOSURE}") > 0 && at("{EXCHANGE_DISCLOSURE}") < at("<table"), "the disclosure comes before the table");
  assert.ok(!/<details|<summary/.test(tsx), "nothing behind a toggle");
  assert.match(tsx, /<table className="xch-tb"[^>]*aria-describedby=\{`\$\{id\}-dis`\}/);
  const css = stripCss(read(CSS));
  for (const [rule] of css.matchAll(/[^{}]*\.xch-dis[^{}]*\{[^}]*\}/g)) {
    assert.ok(!/display:\s*none|visibility:\s*hidden|clip:|opacity:\s*0|font-size:\s*(?:[0-9]|1[01])px/.test(rule), rule.trim());
  }
  // in text colour at 14 px, so it reads next to the muted labels
  assert.match(css, /\.xch-dis \{[^}]*font: 500 14px\/1\.35 var\(--swarm-font-body\); color: var\(--swarm-text\);/);
  // every link's accessible name says it is a referral link
  assert.equal(EXCHANGE_LINK_NOTE, " (referral link, opens in a new tab)");
  // and Sources and method says so in full
  const ref = EXCHANGE_DEFINITIONS.find((d) => d.term === "Referral links");
  assert.ok(ref && /may earn/.test(ref.text) && /BTCC, Kalshi and Kraken/.test(ref.text));
});

test("links: the name is the row's one link, new tab, sponsored, no Referer, and nothing of the Join Swarm buttons", () => {
  const tsx = code(SECTION);
  const anchors = [...tsx.matchAll(/<a\b[^>]*>/g)].map(([t]) => t);
  assert.equal(anchors.length, 1, "one link per row, rendered from the one template");
  for (const a of anchors) {
    assert.match(a, /\bhref=\{x\.href\}/);
    assert.match(a, /\btarget="_blank"/);
    assert.match(a, /\brel="sponsored noopener noreferrer"/);
    assert.ok(!/data-join|btn-|cta-/.test(a), a);
  }
  assert.match(tsx, /<span className="sr-only">\{EXCHANGE_LINK_NOTE\}<\/span>\s*<\/a>/);
  assert.ok(!/next\/link|<Link\b|<button\b|<img\b|gold/i.test(tsx), "plain links, no buttons, no logos, no gold");
  // the arrow is decorative
  assert.match(tsx, /<svg className="xch-ic"[^>]*aria-hidden="true" focusable="false">/);
  // a real table: column headers, a row header per exchange, the explicit roles for the phones' card layout
  assert.match(tsx, /<th key=\{c\} scope="col" role="columnheader">/);
  assert.match(tsx, /<th scope="row" role="rowheader" className="xch-n">/);
  assert.ok(!/\brank\b/i.test(tsx), "no rank");
});

test("colours: no gold, and the chips never wear the hub's up, down, long or short colours", () => {
  const css = stripCss(read(CSS));
  assert.ok(!/gold|#F5C542|#D99A1E/i.test(css), "no gold");
  assert.ok(!/--viz-(?:long|short|up|down|div)/.test(css), "no direction colours");
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css), "colours only through the tokens");
  assert.match(css, /\.xch-k \{[^}]*border: 1px solid var\(--swarm-line\);[^}]*background: var\(--swarm-ground\);/);
});

test("phones: each row a card in the same table, the header row visually hidden (never removed), empty offers gone", () => {
  const css = stripCss(read(CSS));
  const phone = /@container \(max-width: 599px\) \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(phone, "a 599 px container rule");
  const body = phone[1];
  assert.match(body, /\.xch-tb, \.xch-tb tbody \{ display: block; \}/);
  assert.match(body, /\.xch-tb thead \{ position: absolute; width: 1px; height: 1px;[^}]*clip: rect\(0 0 0 0\);/);
  assert.ok(!/thead[^{]*\{[^}]*display:\s*none/.test(css), "the header row is never removed");
  assert.match(body, /\.xch-tb tbody tr \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(body, /\.xch-off:empty \{ display: none; \}/);
  // touch: a 44 px target
  assert.match(css, /@media \(max-width: 640px\), \(pointer: coarse\) \{\s*\.xch-a \{ min-height: 44px; \}/);
  // no icon buttons in this header: the title keeps no 44 px row, so the disclosure sits right under it
  assert.match(css, /\.xch > \.p-head > \.p-title \{ min-height: 0; \}/);
  // wide panels: the first columns keep their width, so a chip is never a screen away from its name
  assert.match(css, /@container \(min-width: 1200px\) \{\s*\.xch-tb thead th:nth-child\(1\) \{ width: 240px; \}\s*\.xch-tb thead th:nth-child\(2\) \{ width: 420px; \}/);
});

test("placement: after The Attention Cycle and before the CTA, in the nav and the phone menu, its own Sources and method group", () => {
  const page = read(`${HUB}page.tsx`);
  const at = (s) => page.indexOf(s);
  assert.ok(at("<AttentionSection />") < at("<ExchangesSection />") && at("<ExchangesSection />") < at("<SaleCta ") && at("<SaleCta ") < at("<Footer "), "Attention, Exchanges, CTA, footer");
  // the CTA stays right above the footer: with a section between them its button sat in the top 56 px at the page's
  // end on desktop, which the gold hand-off's observer ignores (the phones' top bar), and two gold buttons showed
  assert.match(page, /<ExchangesSection \/>\s*<SaleCta [^>]*\/>\s*<Footer /);
  assert.ok(at('import "./hub.css"') < at('import "./charts-exchanges.css"') && at('import "./charts-attention.css"') < at('import "./charts-exchanges.css"'));
  assert.match(page, /\{ title: EXCHANGES_SECTION\.label, items: EXCHANGE_DEFINITIONS \}/);
  // the section's anchor is the nav's id
  const tsx = read(SECTION);
  assert.match(tsx, /const \{ id, label \} = EXCHANGES_SECTION;/);
  assert.match(tsx, /<section className="sec panel xch" id=\{id\} aria-labelledby=\{`\$\{id\}-h`\}>/);
  // the nav (sidebar and phone menu share SectionLinks) ends with it
  const side = read(`${HUB}_components/Sidebar.tsx`);
  assert.match(side, /\{ id: "attention", label: "The Attention Cycle" \},\s*EXCHANGES_SECTION,\s*\] as const;/);
  assert.match(side, /import \{ EXCHANGES_SECTION \} from "@\/lib\/hub\/exchanges";/);
  // the referral hosts are named in lib/hub/exchanges.ts and nowhere else on the hub
  assert.ok(!/keychain\.club|kalshi\.com|kraken\.com/.test(tsx + page + side), "the links live in lib/hub/exchanges.ts");
});

test("the gold hand-off is untouched: Join Swarm links and gold buttons stay where they were", () => {
  const count = (f, re) => (code(f).match(re) || []).length;
  assert.equal(count(`${HUB}_components/Sidebar.tsx`, /data-join=""/g), 1);
  assert.equal(count(`${HUB}_components/SaleCta.tsx`, /data-join=""/g), 2);
  assert.equal(count(SECTION, /data-join|cta-btn|btn-gold|join-side/g), 0);
  const client = read(`${HUB}_components/HubClient.tsx`);
  assert.match(client, /document\.querySelectorAll<HTMLElement>\("\.cta-btn"\)/);
  assert.match(client, /html\.dataset\.cta = seen\.size \? "in" : "out";/);
});

test("scrollspy: at the page's end the last section on screen is current, so the nav can reach Exchanges I use", () => {
  const client = read(`${HUB}_components/HubClient.tsx`);
  assert.match(client, /if \(el && el\.getBoundingClientRect\(\)\.top <= 140\) current = id;/);
  assert.match(
    client,
    /if \(Math\.ceil\(scrollY \+ innerHeight\) >= document\.documentElement\.scrollHeight - 2\) \{\s*for \(const id of spyIds\) \{\s*const el = document\.getElementById\(id\);\s*if \(el && el\.getBoundingClientRect\(\)\.top < innerHeight\) current = id;/,
  );
});

test("Sources and method: what each label means, the offer dated and its source named", () => {
  assert.deepEqual(EXCHANGE_DEFINITIONS.map((d) => d.term), ["Referral links", "KYC", "Offer", "BTCC link"]);
  const def = Object.fromEntries(EXCHANGE_DEFINITIONS.map((d) => [d.term, d.text]));
  assert.match(def.KYC, /^Know your customer/);
  // BTCC's No KYC rests on Jesus's word; BTCC's own pages conflict on withdrawals, so nothing here states its limits
  assert.match(def.KYC, /BTCC's No KYC is as Jesus Martinez gave it on Dec 15, 2026/);
  assert.ok(!/withdraw|limit/i.test(def.KYC), def.KYC);
  assert.match(def.Offer, /as Jesus Martinez gave it on Dec 15, 2026: trade \$25, get \$55\. Kalshi's terms apply/);
  assert.match(def["BTCC link"], /Key \(keychain\.club\)/);
  for (const d of EXCHANGE_DEFINITIONS) assert.ok(!/https?:\/\//.test(d.text), `${d.term}: no URL in the text`);
});

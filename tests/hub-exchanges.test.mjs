// Exchanges I use (Jesus, Dec 15, 2026): the hub's last section, before the Join Swarm CTA. Three of his referral links
// as given, in his order; what he uses each for, a KYC chip and the offers he gave, as labels, in his words (at the
// release candidate: take off "referral links", "just trust what im saying", "btcc 20% deposit bonus"; from his first
// ask, "copytrade me" on BTCC with no KYC and Kalshi's "trade $25 get $55"). No disclosure line and no "Referral
// links" footer line; rel="sponsored" stays on every link, unseen. No gold, no buttons, nothing that touches the CTA's
// gold hand-off. Like the hub's other guards these read the sources (the TSX cannot be loaded by Node's type stripping).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXCHANGES,
  EXCHANGES_SECTION,
  EXCHANGE_COLUMNS,
  EXCHANGE_DEFINITIONS,
  EXCHANGE_LINK_NOTE,
  BTCC_AD,
} from "../lib/hub/exchanges.ts";
import * as exchanges from "../lib/hub/exchanges.ts";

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
      // his "copytrade me" on BTCC, in his first person, as the section's title is ("Exchanges I use")
      ["BTCC", "Copy my trades", "No KYC"],
      ["Kalshi", "Prediction markets", "KYC"],
      ["Kraken", "Offramping, main spot holdings", "KYC"],
    ],
  );
  // the two offers he gave, in his words (BTCC's "20% deposit bonus up to $30,000", Jesus's "Yes, match them" on Dec 16,
  // 2026; Kalshi's "trade $25 get $55" with its comma);
  // Kraken has none, an empty cell, never n/a or a dash
  assert.deepEqual(
    EXCHANGES.map((x) => [x.name, x.offer]),
    [
      ["BTCC", "20% deposit bonus up to $30,000"],
      ["Kalshi", "Trade $25, get $55"],
      ["Kraken", null],
    ],
  );
  // only BTCC says copying: the other rows are what he uses them for
  for (const x of EXCHANGES.filter((e) => e.name !== "BTCC")) assert.ok(!/\bcop(?:y|ies|ying)\b|\btrades\b/i.test(x.use), `${x.name}: "${x.use}"`);
  assert.deepEqual([...EXCHANGE_COLUMNS], ["Exchange", "Used for", "KYC", "Offer"], "no rank column");
  assert.deepEqual({ ...EXCHANGES_SECTION }, { id: "exchanges", label: "Exchanges I use" });
});

test("copy: labels of at most 6 words, no dashes, no superlatives or hype, nothing the site rules forbid", () => {
  const shown = [
    EXCHANGES_SECTION.label,
    ...EXCHANGE_COLUMNS,
    ...EXCHANGES.flatMap((x) => [x.name, x.use, x.kyc, x.offer ?? ""]),
    // the Crypto heatmap's Bubbles view ad (Jesus, Dec 16, 2026)
    BTCC_AD.chip,
    BTCC_AD.name,
    ...BTCC_AD.lines,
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

test("no disclosure line (Jesus: take off \"referral links\"): the header is the title, then the table; rel=sponsored stays unseen", () => {
  assert.ok(!("EXCHANGE_DISCLOSURE" in exchanges), "no disclosure constant");
  const tsx = read(SECTION);
  // the panel's header holds the title alone, and the table is labelled by it (no aria-describedby on a line now gone)
  assert.match(tsx, /<div className="p-head">\s*<h2 className="p-title" id=\{`\$\{id\}-h`\}>\s*\{label\}\s*<\/h2>\s*<\/div>\s*<div className="p-body">\s*<table className="xch-tb" role="table" aria-labelledby=\{`\$\{id\}-h`\}>/);
  assert.ok(!/xch-dis|aria-describedby|-dis`/.test(code(SECTION)), "no disclosure element or reference");
  assert.ok(!/\.xch-dis\b/.test(stripCss(read(CSS))), "no disclosure style left");
  // nothing a visitor reads says referral, affiliate or earning: not the rows, the columns, the title, the footer lines
  // or what a screen reader hears after each name
  const seen = [
    EXCHANGES_SECTION.label,
    ...EXCHANGE_COLUMNS,
    ...EXCHANGES.flatMap((x) => [x.name, x.use, x.kyc, x.offer ?? ""]),
    ...EXCHANGE_DEFINITIONS.flatMap((d) => [d.term, d.text]),
    EXCHANGE_LINK_NOTE,
  ];
  for (const t of seen) assert.ok(!/referral|affiliate|\bearn|commission|sponsored/i.test(t), `"${t}"`);
  assert.equal(EXCHANGE_LINK_NOTE, " (opens in a new tab)");
  // the paid-link label stays on every link, where no visitor sees it (next test: rel="sponsored noopener noreferrer")
  assert.match(code(SECTION), /<a className="xch-a" href=\{x\.href\} target="_blank" rel="sponsored noopener noreferrer">/);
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
  // no icon buttons in this header: the title keeps no 44 px row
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

test("Sources and method: what each label means, the offers dated and their source named, nothing more claimed", () => {
  // no "Referral links" line (Jesus, Dec 15, 2026: take off "referral links")
  // "BTCC ad": the Bubbles view's ad, next to the Offer line (Jesus, Dec 16, 2026: "20% deposit bonus up to $30,000")
  assert.deepEqual(EXCHANGE_DEFINITIONS.map((d) => d.term), ["KYC", "Offer", "BTCC ad", "BTCC link"]);
  const def = Object.fromEntries(EXCHANGE_DEFINITIONS.map((d) => [d.term, d.text]));
  assert.match(def.KYC, /^Know your customer/);
  // BTCC's No KYC rests on Jesus's word; BTCC's own pages conflict on withdrawals, so nothing here states its limits
  assert.match(def.KYC, /BTCC's No KYC is as Jesus Martinez gave it on Dec 15, 2026/);
  assert.ok(!/withdraw|limit/i.test(def.KYC), def.KYC);
  // both offers as he gave them, dated, each exchange's own terms; no eligibility, payout or amount he did not give
  assert.equal(def.Offer, "As Jesus Martinez gave them: BTCC, a 20% deposit bonus up to $30,000 (Dec 16, 2026); Kalshi, trade $25, get $55 (Dec 15, 2026). Each exchange's own terms apply.");
  for (const x of EXCHANGES.filter((e) => e.offer)) assert.ok(def.Offer.toLowerCase().includes(x.offer.toLowerCase()), `${x.name}'s offer is the cell's words`);
  assert.equal(
    def["BTCC ad"],
    "In the Crypto heatmap's Bubbles view, as Jesus Martinez gave it on Dec 16, 2026: BTCC, a 20% deposit bonus up to $30,000. Each exchange's own terms apply.",
  );
  assert.equal(BTCC_AD.href, LINKS.BTCC, "the ad bubble reuses the BTCC row's link");
  assert.equal(BTCC_AD.label, "Ad: BTCC, 20% deposit bonus up to $30,000");
  assert.equal(`${BTCC_AD.lines.join(" ")}`, "20% deposit bonus up to $30,000");
  assert.match(def["BTCC link"], /Key \(keychain\.club\)/);
  for (const d of EXCHANGE_DEFINITIONS) assert.ok(!/https?:\/\//.test(d.text), `${d.term}: no URL in the text`);
});

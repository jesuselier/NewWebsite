// The Bittensor jump bar (Dec 14, 2026, PLAN 6.2) and the section's new order: four one-word chips to the groups
// (a chip only when its panel is on the page), its own spy attribute (never the Sidebar's data-spy), sticky and landing
// rules scoped to #bittensor, never gold.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const jump = read(`${HUB}_components/BtJump.tsx`);
const section = read(`${HUB}_components/BittensorSection.tsx`);
const css = read(`${HUB}charts-bittensor.css`);
const b1Start = css.indexOf("/* ---------- Chain track, B1");
// the B1 block runs to the next block header (the market track's TAO vs BTC block follows it since the merge)
const b1End = css.indexOf("/* ---------- ", b1Start + 1);
const b1 = css.slice(b1Start, b1End < 0 ? undefined : b1End);

test("the bar: a nav named Bittensor, four one-word chips to the groups' first panels, shown only when the panel is there", () => {
  assert.match(jump, /<nav className="bt-jump" aria-label="Bittensor" ref=\{ref\}>/);
  const groups = [...jump.matchAll(/\{ id: "([a-z0-9-]+)", label: "([A-Za-z]+)" \}/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(groups, [["tao", "Price"], ["supply", "Supply"], ["staking", "Staking"], ["sumprices", "Subnets"]]);
  assert.match(jump, /BT_GROUPS\.filter\(\(g\) => present\.includes\(g\.id\)\)/);
  // one single-panel chip (Dec 15, 2026): News, after Price, only when the announcements panel is on the page
  assert.match(jump, /export const BT_SINGLES = \[\{ id: "announcements", label: "News", after: "tao" \}\] as const;/);
  assert.match(jump, /BT_SINGLES\.filter\(\(s\) => s\.after === g\.id && singles\.includes\(s\.id\)\)/);
  assert.match(section, /<BtJump present=\{\[[^\]]*\]\} singles=\{props\.announcements\.length \? \["announcements"\] : \[\]\} \/>/);
  // with News the five chips stay on one row at 320 px (measured: 282 of 288 px at 7 px padding and a 2 px gap)
  assert.match(b1, /@media \(max-width: 369px\) \{ #bittensor \.bt-jump:has\(a\[data-bt-single\]\) a \{ padding: 0 9px; \}/);
  assert.match(b1, /@media \(max-width: 349px\) \{ #bittensor \.bt-jump:has\(a\[data-bt-single\]\) \{ gap: 2px; \} #bittensor \.bt-jump:has\(a\[data-bt-single\]\) a \{ padding: 0 7px; \}/);
  // the section passes the panels it renders; each has that id
  const present = JSON.parse(/<BtJump present=\{(\[[^\]]*\])\}/.exec(section)[1]);
  assert.deepEqual(present, ["tao", "supply", "staking", "sumprices"]);
  const ids = new Set();
  for (const f of ["BittensorSection.tsx", "StakingPanel.tsx", "SupplyPanel.tsx", "Announcements.tsx"]) for (const [, id] of read(`${HUB}_components/${f}`).matchAll(/\bid="([a-z0-9-]+)"/g)) ids.add(id);
  for (const id of [...present, "announcements"]) assert.ok(ids.has(id), `#${id} is a panel on the page`);
  // News sits right after TAO price, inside the Price group, before TAO DCA
  assert.ok(section.indexOf("<TaoPanel ") < section.indexOf("<Announcements ") && section.indexOf("<Announcements ") < section.indexOf("<DcaPanel "));
  // Supply's chip shows with its panel (chain track B3, Dec 14, 2026), the panel before Staking's
  assert.ok(section.indexOf("<SupplyPanel ") < section.indexOf("<StakingPanel "), "Supply's chip lands on its panel");
  // the first child of the section's grid, before every panel
  assert.ok(section.indexOf("<BtJump ") < section.indexOf("<TaoPanel "));
  assert.ok(!/<p\b|<h[1-6]\b/.test(jump), "no paragraph or heading in the bar");
});

test("the spy: its own attribute and rule (the last group at or above 140 px), aria-current, never data-spy", () => {
  assert.ok(!/data-spy/.test(jump), "HubClient reads every [data-spy]: the Sidebar's highlight is not the bar's");
  assert.match(jump, /data-bt-jump=\{c\.id\}/);
  assert.match(jump, /const SPY_TOP = 140;/);
  assert.match(jump, /const r = el\.getBoundingClientRect\(\);/);
  assert.match(jump, /if \(r\.top <= SPY_TOP\) current = a\.dataset\.btJump/);
  // a single panel's chip is current only while its panel is across the line; then its group's again
  assert.match(jump, /data-bt-single=\{c\.single \? "" : undefined\}/);
  assert.match(jump, /else if \(r\.top <= SPY_TOP && r\.bottom > SPY_TOP\) single = a\.dataset\.btJump/);
  assert.match(jump, /if \(single\) current = single;/);
  assert.match(jump, /a\.setAttribute\("aria-current", "true"\)/);
  assert.match(jump, /addEventListener\("scroll", onScroll, \{ passive: true \}\)/);
  assert.match(jump, /^"use client";/);
});

test("the CSS: sticky at the top from 1,024 px and under the 56 px bar below, under .side, 44 px, landing margins, all in #bittensor", () => {
  assert.match(b1, /#bittensor \.bt-jump \{\s*grid-column: 1 \/ -1; position: sticky; top: 0; z-index: 15;/);
  const z = Number(/#bittensor \.bt-jump \{[^}]*z-index: (\d+)/.exec(b1)[1]);
  assert.ok(z < 20, "below .side (20)");
  assert.match(b1, /height: 44px;/);
  assert.match(b1, /#bittensor \.bt-jump a \{[^}]*height: 44px;/);
  assert.match(b1, /@media \(max-width: 1023px\) \{ #bittensor \.bt-jump \{ top: 56px; \} \}/);
  assert.match(b1, /#bittensor \.panel, #bittensor details\.tv \{ scroll-margin-top: 56px; \}/);
  assert.match(b1, /@media \(max-width: 1023px\) \{ #bittensor \.panel, #bittensor details\.tv \{ scroll-margin-top: 112px; \} \}/);
  assert.match(b1, /a\[aria-current="true"\] \{ color: var\(--swarm-text\); border-bottom-color: var\(--swarm-text\); \}/);
  // every selector in the block is the section's or a bt- class (the no-JS rules, final review fixes, Dec 15, 2026, are
  // the section's under html:not([data-js]))
  const code = b1.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, sel] of code.matchAll(/(?:^|\})\s*([^{}@]+?)\s*\{/g)) {
    for (const one of sel.split(",")) assert.ok(/^\s*(html:not\(\[data-js\]\) )?(#bittensor\b|\.bt-)/.test(one), `"${one.trim()}" is not scoped`);
  }
  assert.ok(!/gold|#F5C542|#D99A1E/i.test(code), "no gold");
  assert.ok(!/scroll-margin/.test(read(`${HUB}hub.css`).split("\n").filter((l) => /bittensor|bt-/.test(l)).join("\n")), "hub.css is untouched");
});

test("a shared link to a Bittensor panel lands again, instantly, after load (smooth scrolling ran during hydration)", () => {
  // Dec 14, 2026 review: /#dereg at 1,440 px with JavaScript and default motion left the panel's head 124 px under the bar.
  // Since the merge with the market track one component (HashLanding.tsx) lands every anchor of the section; the bar
  // itself no longer scrolls.
  const land = read(`${HUB}_components/HashLanding.tsx`);
  assert.match(land, /decodeURIComponent\(location\.hash\.slice\(1\)\)/);
  assert.match(land, /try \{[\s\S]*?decodeURIComponent[\s\S]*?\} catch \{\s*return;\s*\}/, "a malformed fragment never throws in the effect");
  assert.match(land, /if \(!el \|\| !el\.closest\("#bittensor"\)\) return;/, "only for a panel of this section");
  assert.match(land, /if \(document\.readyState === "complete"\) afterLoad\(\);\s*else addEventListener\("load", afterLoad, \{ once: true \}\);/);
  assert.match(land, /raf = requestAnimationFrame\(\(\) => \{\s*raf = requestAnimationFrame\(land\);/, "two frames after load");
  assert.match(land, /el\.scrollIntoView\(\{ behavior: "instant", block: "start" \}\)/);
  for (const ev of ["wheel", "touchstart", "keydown", "mousedown"]) assert.ok(land.includes(`"${ev}"`), `${ev} by the reader cancels it`);
  assert.ok(!/scrollIntoView|location\.hash/.test(jump), "the bar does not land links itself (one landing, not two)");
});

test("review fixes in the CSS: 44 px wide chips, the Staking subs on one line, four Staking tiles without the root read", () => {
  // Price was 43 px wide at 320 px
  assert.match(b1, /#bittensor \.bt-jump a \{[^}]*min-width: 44px;/);
  // the split tile's sub sat 7 px above its neighbours' at 1,440 px
  assert.match(b1, /\.bt-stake \.tile-v \{ align-self: stretch; align-content: space-between; \}/);
  assert.match(b1, /\.bt-stake \.tiles\[data-n="4"\] \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
  assert.match(b1, /@container \(max-width: 879px\) \{ \.bt-stake \.tiles\[data-n="4"\] \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); \} \}/);
  const panel = read(`${HUB}_components/StakingPanel.tsx`);
  assert.match(panel, /<StatTiles items=\{t\.items\} \/>/, "the tiles come from stakingTiles (tested there)");
});

test("the order: Price (TAO price, DCA), Staking, then Subnets (Sum, heatmap, screener, Largest subnets 30 days, Emission, Dereg)", () => {
  const at = (s) => {
    const i = section.indexOf(s);
    assert.ok(i > 0, s);
    return i;
  };
  const order = ["<BtJump ", "<TaoPanel ", "<DcaPanel ", "<StakingPanel ", "<SumPanel ", "<SubnetHeatmap ", 'id="screener"', "<SubnetsPanel ", "<EmissionPanel ", "<DeregPanel "].map(at);
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] < order[i], `order at ${i}`);
});

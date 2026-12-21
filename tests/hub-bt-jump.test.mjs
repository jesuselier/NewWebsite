// The Bittensor jump bar (Dec 14, 2026, PLAN 6.2) and the section's order (Jesus's, Dec 16, 2026): five one-word chips
// at most to the groups, in page order (a chip only when its panel is on the page), its own spy attribute (never the
// Sidebar's data-spy), sticky and landing rules scoped to #bittensor, never gold.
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

test("the bar: a nav named Bittensor, five one-word chips at most, in page order, each on its group's first panel, shown only when the panel is there", () => {
  assert.match(jump, /<nav className="bt-jump" aria-label="Bittensor" ref=\{ref\}>/);
  const groups = [...jump.matchAll(/\{ id: "([a-z0-9-]+)", label: "([A-Za-z]+)" \}/g)].map((m) => [m[1], m[2]]);
  // Dec 16, 2026: News first (the announcements, the section's first panel), Price (TAO price, USD and BTC), Subnets
  // (the heatmap, the screener and Sum of subnet prices under it), Supply (Supply, then the chain's panels) and DCA (the
  // section's last). Staking lost its chip when it moved down; no chip for a single panel any more
  assert.deepEqual(groups, [["announcements", "News"], ["tao", "Price"], ["subnet-heatmap", "Subnets"], ["supply", "Supply"], ["dca", "DCA"]]);
  assert.ok(groups.length <= 5);
  assert.match(jump, /BT_GROUPS\.filter\(\(g\) => present\.includes\(g\.id\)\)/);
  assert.ok(!/BT_SINGLES|singles|data-bt-single/.test(jump + section + css), "no single-panel chip left");
  // News only when the announcements panel is on the page
  assert.match(section, /^const BT_CHIPS = \["tao", "subnet-heatmap", "supply", "dca"\];$/m);
  assert.match(section, /<BtJump present=\{props\.announcements\.length \? \["announcements", \.\.\.BT_CHIPS\] : BT_CHIPS\} \/>/);
  // with five chips they stay on one row at 320 px
  assert.match(b1, /@media \(max-width: 369px\) \{ #bittensor \.bt-jump:has\(a:nth-child\(5\)\) a \{ padding: 0 9px; \}/);
  assert.match(b1, /@media \(max-width: 349px\) \{ #bittensor \.bt-jump:has\(a:nth-child\(5\)\) \{ gap: 2px; \} #bittensor \.bt-jump:has\(a:nth-child\(5\)\) a \{ padding: 0 7px; \}/);
  // each chip's id is a panel the section renders
  const ids = new Set();
  for (const f of ["BittensorSection.tsx", "SubnetHeatmap.tsx", "SupplyPanel.tsx", "Announcements.tsx"]) for (const [, id] of read(`${HUB}_components/${f}`).matchAll(/\bid="([a-z0-9-]+)"/g)) ids.add(id);
  for (const [id] of groups) assert.ok(ids.has(id), `#${id} is a panel on the page`);
  // the chips in page order, each on its group's first panel
  const at = (s) => section.indexOf(s);
  const panels = ["<Announcements ", "<TaoPanel ", "<SubnetHeatmap ", "<SupplyPanel ", "<DcaPanel "].map(at);
  for (let i = 1; i < panels.length; i++) assert.ok(panels[i - 1] > 0 && panels[i - 1] < panels[i], `chip ${i} after chip ${i - 1}`);
  // the first child of the section's grid, before every panel
  assert.ok(at("<BtJump ") > 0 && at("<BtJump ") < at("<Announcements "));
  assert.ok(!/<p\b|<h[1-6]\b/.test(jump), "no paragraph or heading in the bar");
});

test("the spy: its own attribute and rule (the last group at or above 140 px), aria-current, never data-spy", () => {
  assert.ok(!/data-spy/.test(jump), "HubClient reads every [data-spy]: the Sidebar's highlight is not the bar's");
  assert.match(jump, /data-bt-jump=\{c\.id\}/);
  assert.match(jump, /const SPY_TOP = 140;/);
  // the last group whose first panel's top is at or above the line (every chip is a group's since Dec 16, 2026)
  assert.match(jump, /if \(el\.getBoundingClientRect\(\)\.top <= SPY_TOP\) current = a\.dataset\.btJump/);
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
  // an old anchor kept at a panel's top (.p-alias: TAO price's taobtc and taoperp, Dec 16, 2026) lands as the panel
  assert.match(b1, /#bittensor \.panel, #bittensor \.p-alias, #bittensor details\.tv \{ scroll-margin-top: 56px; \}/);
  assert.match(b1, /@media \(max-width: 1023px\) \{ #bittensor \.panel, #bittensor \.p-alias, #bittensor details\.tv \{ scroll-margin-top: 112px; \} \}/);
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
  assert.match(land, /if \(!el \|\| !el\.closest\("#bittensor, #trending, #attention, #exchanges"\)\) return;/, "only for a panel of this section, Trending subnets right above it, or the two sections under it");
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

test("the order (Jesus, Dec 16, 2026): announcements, TAO price, the subnets, Stake flow under Sum of prices, Staking under Supply, TAO DCA last", () => {
  const at = (s) => {
    const i = section.indexOf(s);
    assert.ok(i > 0, s);
    return i;
  };
  const order = ["<BtJump ", "<Announcements ", "<TaoPanel ", "<SubnetHeatmap ", 'id="screener"', "<SumPanel ", "<StakeFlowPanel ", "<ShortsPanel ", "<SupplyPanel ", "<StakingPanel ", "<SubnetsPanel ", "<EmissionPanel ", "<DeregPanel ", "<DcaPanel "].map(at);
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1] < order[i], `order at ${i}`);
});

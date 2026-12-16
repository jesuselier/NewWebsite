// The TAO hub's final review fixes (Dec 15, 2026), each guarded here against the merged tree it was found on (5b17239):
// the TAO vs BTC phone tiles (V2) and the 200D avg's precision (V6), unavailable panels (V3), Supply's measured window
// (V4, chain-2), the footer lines (MKT-2, chain-3), the Root Prop blank (chain-5, V16), the τ units (V5), the no-JS
// switches (V10), TAO price's This month open (V15) and the subnet heatmap's Up tile and lists line (V16, V14). Numbers
// are written out by hand; markup and CSS are read from source, as the other hub tests do. The TAO perp panel's own
// fixes (V1, MKT-1) went with the panel (Dec 15, 2026: Jesus, "tao perp isn't useful"); hub-bt-perp-gone.test.mjs
// checks that it is gone.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as taoBtc from "../lib/hub/charts/taoBtc.ts";
import { signedTao, supplyHow, supplyTiles, supplyView } from "../lib/hub/charts/supply.ts";
import { mintedBetween, netPlan } from "../lib/hub/supply.ts";
import * as screener from "../lib/hub/screener.ts";
import { SUBNET_EXTRA_DEFINITIONS, bittensorDefinitions } from "../lib/hub/definitions.ts";

// read through the modules (not named imports), so each test below fails on its own on the tree before these fixes
const taoBtcDown = (a, b) => {
  assert.equal(typeof taoBtc.taoBtcDown, "function", "taoBtcDown");
  return taoBtc.taoBtcDown(a, b);
};
const rootPropCell = (r) => {
  assert.equal(typeof screener.rootPropCell, "function", "rootPropCell");
  return screener.rootPropCell(r);
};

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub";
const CSS = read(`${HUB}/charts-bittensor.css`);
const term = (list, t) => {
  const d = list.find((x) => x.term === t);
  assert.ok(d, t);
  return d.text;
};

// ---------- V2, V6: TAO vs BTC's tiles

test("V2: Volatility 30D has a phone label and its unit is for screen readers under a 440 px panel", () => {
  const tsx = read(`${HUB}/_components/charts/TaoBtc.tsx`);
  assert.match(tsx, /short: "Vol 30D"/);
  assert.match(CSS, /@container \(max-width: 439px\) \{ \.tb-p \.tile-v \.tile-u \{ position: absolute; width: 1px; height: 1px;[^}]*clip: rect\(0 0 0 0\)/);
});

test("V6: the 200D avg sub at the ratio tile's own 4 significant digits", () => {
  assert.match(read(`${HUB}/_components/charts/TaoBtc.tsx`), /sub: stats\.avg !== null \? `\$\{ratioText\(stats\.avg, 4\)\} BTC`/);
});

// ---------- V3: unavailable panels

test("V3: an unavailable panel is its title and its line (no empty body), and the line names the read that failed", () => {
  assert.match(CSS, /#bittensor \.panel\[data-state="unavailable"\] > \.p-body \{ display: none; \}/);
  assert.equal(taoBtcDown(false, true), "Unavailable. Hyperliquid's TAO candles did not answer, so no TAO/BTC ratio is shown.");
  assert.equal(taoBtcDown(true, false), "Unavailable. Hyperliquid's BTC candles did not answer, so no TAO/BTC ratio is shown.");
  assert.equal(taoBtcDown(false, false), "Unavailable. Hyperliquid's TAO and BTC candles did not answer, so no TAO/BTC ratio is shown.");
  const sec = read(`${HUB}/_components/BittensorSection.tsx`);
  assert.ok(sec.includes(`const HL_DOWN = "Unavailable. Hyperliquid's TAO candles did not answer, so no TAO price is shown.";`));
  assert.ok(sec.includes(`const DCA_DOWN = "Unavailable. Hyperliquid's TAO candles did not answer, so no DCA is shown.";`));
  assert.ok(!sec.includes('"Unavailable. Hyperliquid did not answer'));
  // the Updated line: the chain's snapshot, else TAO's candles. Not the marks since the TAO perp panel went (Dec 15,
  // 2026): with the chain and the candles down no panel shows them, so no time is claimed for them
  assert.match(sec, /updated=\{asOf \?\? \(props\.tao\.ok \? props\.tao\.asOf : null\)\}/);
  // no fixed empty frame left behind the Unavailable cover (TAO vs BTC's panel, TaoBtcPanel.tsx, became TAO price's BTC
  // view on Dec 16, 2026: without BTC's closes the view is not offered, so it has no empty frame at all)
  assert.ok(!/bt-empty[^>]*minHeight/.test(read(`${HUB}/_components/charts/TaoView.tsx`)), "TaoView.tsx");
});

// ---------- V4, chain-2: Supply's Net issued 30D is the measured window

test("V4: Net issued 30D's tile is the window's measured TAO, the window line's number; Minted in window is the same window's", () => {
  // the 30D day block 29.25 days of block time back (the plan's first day block after H - 216,000)
  const head = 9_722_045;
  const plan = netPlan(head);
  const from = plan.d30[0];
  const DAY = 86_400_000;
  const now = { block: head, ts: Date.UTC(2026, 11, 14, 21), issuedTao: 11_830_008 };
  const fromTs = now.ts - 29.25 * DAY;
  const issuedFrom = 11_730_000; // 100,008 τ over the window
  const rao = (t) => BigInt(Math.round(t * 1e9)).toString();
  const net = { ...plan, days: [{ block: from, ts: fromTs, issued: rao(issuedFrom), stake: null, root: null, beta: null, spec: 459 }] };
  const v = supplyView(net, now, 0.5);
  assert.equal(v.net30.from.block, from);
  const tile = supplyTiles(v).find((t) => t.label === "Net issued 30D");
  assert.equal(tile.value, "+100,008", "the window's own TAO, never scaled to 30 days (+102,572)");
  assert.equal(tile.value, signedTao(v.net30.deltaTao));
  assert.equal(tile.sub, `${Math.round(100_008 / 29.25).toLocaleString("en-US")} τ a day`);
  assert.deepEqual(tile.compact, { text: "+100K", under: 440 });
  const how = supplyHow(v);
  assert.ok(how.find((h) => h.term === "Net issued window").text.endsWith(`, ${tile.value} τ`));
  assert.equal(v.minted30, mintedBetween(from, head));
  assert.equal(how.find((h) => h.term === "Minted in window").text, `${Math.round(mintedBetween(from, head)).toLocaleString("en-US")} τ`);
  assert.ok(!how.some((h) => h.term === "Minted over the same 30 days"));
  // its footer line no longer says "times 30"
  const def = term(bittensorDefinitions(), "Net issued 30D");
  assert.ok(!def.includes("times 30") && def.includes("29 to 30 days"), def);
});

test("supply review, Dec 15, 2026: the footer's Recount names the two marked steps and the unmarked recounts", () => {
  // every runtime upgrade from mid 2024 into 2026 ran migrate_init_total_issuance; the archive at runtime 297 to 298
  // (+27,724.3 τ) and 298 to 301 (+58,403.3 τ), Aug 2025, shows two of them
  const def = term(bittensorDefinitions(), "Recount");
  assert.ok(def.includes("Marked: Apr 29, 2024 and Jul 7, 2025") && def.includes("unmarked (Aug 2025: +27.7K, +58.4K τ)"), def);
  assert.ok(def.length <= 244 && !/[–—]/.test(def), def);
});

// ---------- MKT-2, chain-3, chain-5: the footer

test("MKT-2, chain-3: the footer names the 90D and 1Y return windows, and every emission role", () => {
  const all = bittensorDefinitions();
  assert.ok(term(all, "Correlation 30D").includes("How to read this adds 90D and 1Y (90 and 365 returns)."));
  assert.ok(term(all, "Volatility 30D").includes("How to read this adds 90D and 1Y (90 and 365 returns)."));
  const roles = term(all, "Emission by role");
  for (const r of ["owners", "miners", "subnet stakers", "root stakers", "burned alpha", "recycled alpha", "gamma"]) assert.ok(roles.includes(r), r);
  for (const d of all) {
    assert.ok(!/[–—]/.test(d.term + d.text), d.term);
    assert.ok(d.text.length <= 244, `${d.term}: ${d.text.length}`);
  }
});

test("chain-5, V16: Root Prop is blank for a subnet the chain does not emit to, never n/a; n/a only for a missing value it should have", () => {
  assert.equal(rootPropCell({ emissionOn: false, started: true, rootProp: null }), "");
  assert.equal(rootPropCell({ emissionOn: true, started: false, rootProp: null }), "");
  assert.equal(rootPropCell({ emissionOn: true, started: true, rootProp: null }), "n/a");
  assert.equal(rootPropCell({ emissionOn: true, started: true, rootProp: 0.1834 }), "18.34%");
  const table = read(`${HUB}/_components/ScreenerTable.tsx`);
  assert.match(table, /case "rootProp":\s*(\/\/[^\n]*\n\s*)?return gone\.includes\(k\) \? <span className="num na">n\/a<\/span> : rootPropCell\(r\) === "" \? null : <Val value=\{r\[k\]\}>\{rootPropCell\(r\)\}<\/Val>;/);
  const detail = read(`${HUB}/_components/SubnetDetail.tsx`);
  assert.match(detail, /\.\.\.\(rootPropCell\(item\) === "" \? \[\] : \[\{ key: "Root Prop"/);
  assert.ok(term(bittensorDefinitions(), "Root Prop").includes("Blank, never n/a, for a subnet not started or switched off whose value is not read"));
});

// ---------- V5: τ beside every TAO amount in the new panels, a space before it

test("V5: Cost 100 τ with its space, and TAO amounts as τ in Sum of prices' tooltip", () => {
  assert.ok(SUBNET_EXTRA_DEFINITIONS.some((d) => d.term === "Cost 100 τ"));
  assert.ok(!bittensorDefinitions().some((d) => d.term === "Cost 100τ"));
  assert.match(read(`${HUB}/_components/SubnetDetail.tsx`), /key: `Cost \$\{COST_SIZE\}\\u00a0τ`/);
  assert.match(read(`${HUB}/_components/Screener.tsx`), /term: `Cost \$\{COST_SIZE\} τ`/);
  assert.match(read("lib/hub/charts/sumPrices.ts"), /value: `\$\{sumText\(p\.sum as number\)\} τ`/);
});

// ---------- V10: the switches without JavaScript

test("V10: without JavaScript a switch shows only its chosen option, and it is not a button", () => {
  assert.match(CSS, /html:not\(\[data-js\]\) #bittensor \.seg button\[aria-checked="false"\] \{ display: none; \}/);
  assert.match(CSS, /html:not\(\[data-js\]\) #bittensor \.seg button \{ pointer-events: none; cursor: default; \}/);
});

// ---------- V15: TAO price's This month

test("V15: TAO price's This month carries the open it is measured from, as Bitcoin sentiment's", () => {
  assert.match(read(`${HUB}/_components/charts/TaoPrice.tsx`), /label: "This month",[\s\S]{0,200}sub: month !== null && open \? `open \$\{usdPrice\(open\[1\]\)\}` : undefined/);
});

// ---------- V16, V14: the subnet heatmap

test("V16, V14: the subnet heatmap's Up tile keeps 'of 138' together; its lists line is labels and numbers", () => {
  const src = read(`${HUB}/_components/charts/Heatmap.tsx`);
  const sub = src.slice(src.indexOf("export function SubnetHeatmapBody("));
  assert.ok(sub.length > 1000);
  assert.ok(sub.includes("{num(stats.up)} <TileUnit>{`of\\u00a0${num(stats.known)}`}</TileUnit>"));
  assert.ok(sub.includes('{ term: "Gainers, Losers", text: `${MOVER_ROWS} each by ${win.label}, ${compact(TOP_MOVER_MIN_TAO)} τ market cap or more` }'));
  assert.ok(!sub.includes("ordered at each minute's refresh"));
});

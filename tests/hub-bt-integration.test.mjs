// Integration fixes on the merged round 2 of the TAO hub (Dec 15, 2026), each checked against raw chain and Hyperliquid
// reads at 00:00 UTC and each failing on the code before it:
// I1 Stake flow's 30D and 90D Root TAO counted root gap days (the 90D tile read +363,102 τ while root's line and How
//    left Sep 16 out); I4 Supply's Inflation sub wrapped on phones; I5 the footer's Bittensor definitions were not in
//    the panels' order.
// The fix round on the review of those (same day): R1 the I5 test takes the subnets track's three lines at their
// panels, R2 Inflation's sub wrapped again from 440 to 460 px of body.
// I2, I3, R3, R4 and R5 were the TAO perp chart's; they went with the panel (Dec 15, 2026: Jesus, "tao perp isn't
// useful"), and so did their fixture, hl-tao-funding-2026-12-14.json.gz (hub-bt-perp-gone.test.mjs).
// Fixture: bt-flow-90d-root-2026-12-14.json.gz (the 91 day blocks of the 90D window of Dec 14, as the hub read them
// from Opentensor's archive node, reduced to the network keys and the rows of root and netuids 1 to 3).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { flowWindow, tao } from "../lib/hub/supply.ts";
import { layoutFlowDays, stakeFlowTiles, windowView } from "../lib/hub/charts/stakeFlow.ts";
import { supplyTiles, supplyView } from "../lib/hub/charts/supply.ts";
import { bittensorDefinitions, FLOW_DEFINITIONS } from "../lib/hub/definitions.ts";
import { utcDay } from "../lib/hub/format.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const gz = (name) => JSON.parse(gunzipSync(readFileSync(new URL(`./fixtures/hub/${name}`, import.meta.url))).toString("utf8"));
const T = BigInt(1e9);

// ---------- I1: Stake flow's Root TAO leaves out the root gap days, as root's line does

const F90 = gz("bt-flow-90d-root-2026-12-14.json.gz");
const DAYS90 = F90.blocks;
const BLOCKS90 = DAYS90.map((d) => d.block);
const net90 = (days, f90) => ({ head: 9_722_045, d30: [], f30: [], f90, monthly: [], days });

test("I1 the 90D window of Dec 14 (block 9,072,000 to 9,720,000): Root TAO +195,082 τ, Sep 16's +168,020 τ left out", () => {
  // the raw archive reads: root's SubnetTAO at the first block, the day after the reconciliation and the last block
  const at = (b) => BigInt(DAYS90.find((d) => d.block === b).root);
  assert.equal(at(9_072_000), BigInt("5302686446089384"));
  assert.equal(at(9_079_200), BigInt("5470706458316996"));
  assert.equal(at(9_720_000), BigInt("5665788041019807"));
  assert.equal(BLOCKS90.length, 91);
  const w = flowWindow(BLOCKS90, DAYS90);
  assert.ok(w.complete);
  assert.equal(w.rootGaps, 1);
  const gapRao = at(9_079_200) - at(9_072_000);
  assert.equal(tao(gapRao).toFixed(2), "168020.01");
  assert.deepEqual(w.rootGapDays, [{ ts: DAYS90[1].ts, tao: tao(gapRao) }]);
  // first to last block was +363,101.59 τ; the gap day out, +195,081.58 τ, the sum of the line's 89 daily changes
  assert.equal(tao(at(9_720_000) - at(9_072_000)).toFixed(2), "363101.59");
  assert.equal(w.root.toFixed(2), "195081.58");
  assert.equal(w.root, tao(at(9_720_000) - at(9_079_200)));
  const line = w.days.filter((d) => d.root !== null);
  assert.equal(line.length, 89);
  assert.ok(Math.abs(line.reduce((s, d) => s + d.root, 0) - w.root) < 1e-6, "the tile is the line's days added up");
  // the panel: the tile, How naming the day left out with its τ
  const v = windowView("90D", net90(DAYS90, BLOCKS90), null, null);
  assert.equal(v.ok, true);
  const tile = stakeFlowTiles(v, 150, 0.75).find((t) => t.short === "Root TAO");
  assert.deepEqual([tile.label, tile.value, tile.unit, tile.tone], ["Root TAO 90D", "+195,082", "τ", "up"]);
  assert.equal(v.how.find((h) => h.term === "Root gaps").text, "1 day over 10,000 τ unbooked, left out: Sep 16 +168,020 τ");
  assert.equal(v.how.find((h) => h.term === "Window").text, "block 9,072,000 to 9,720,000, 90 days");
  assert.ok(!JSON.stringify(v).includes("n/a"));
});

test("I1 the 30D and 90D chart's tooltip on a root gap day names root's change as left out, never n/a", () => {
  const v = windowView("90D", net90(DAYS90, BLOCKS90), null, null);
  assert.equal(v.days[0].root, null, "root's line breaks on Sep 16");
  assert.equal(v.days[0].rootGap.toFixed(2), "168020.01");
  assert.ok(v.days.slice(1).every((d) => d.rootGap === undefined && d.root !== null));
  for (const w of [320, 390, 1000]) {
    const m = layoutFlowDays(v.days, w);
    assert.equal(m.hits.length, 90);
    for (const h of m.hits) assert.ok(!JSON.stringify(h.tip).includes("n/a"), `${w}: ${JSON.stringify(h.tip)}`);
    assert.deepEqual(m.hits[0].tip.rows[1], { a: "+168,020 τ", b: "Root gap, left out" }, "no key: no line there");
    assert.deepEqual(m.hits[1].tip.rows[1], { key: "cat1", a: `${v.days[1].root > 0 ? "+" : ""}${Math.round(v.days[1].root).toLocaleString("en-US")} τ`, b: "Root TAO" });
    assert.equal(m.hits[0].dots, undefined, "no dot where the line is not drawn");
  }
  // a day whose root pool was not read (no root row at either block) has no root row in its tooltip
  const noRoot = DAYS90.slice(0, 3).map((d, i) => (i === 2 ? { ...d, subnets: d.subnets.filter((r) => r[0] !== 0) } : d));
  const nv = flowWindow(noRoot.map((d) => d.block), noRoot);
  const nm = layoutFlowDays(nv.days, 1000);
  assert.equal(nm.hits[1].tip.rows.length, 1);
  assert.ok(!JSON.stringify(nm.hits).includes("n/a"));
});

test("I1 at the next day block (9,727,200) the window moves: Sep 16 leaves 90D, every day's change counts", () => {
  // the newest day block, read after Dec 15, 10:31 UTC: here the last block's values with root's pool 1,234.5 τ
  // higher, booked on neither counter (a day of root claims, under 10,000 τ: no gap)
  const last = DAYS90.at(-1);
  const next = {
    ...last,
    block: 9_727_200,
    ts: last.ts + 7_200 * 12_000,
    root: (BigInt(last.root) + BigInt(1_234_500_000_000)).toString(),
    subnets: last.subnets.map((r) => (r[0] === 0 ? [0, null, r[2], r[3], (BigInt(r[4]) + BigInt(1_234_500_000_000)).toString()] : r)),
  };
  const days = [...DAYS90, next];
  const blocks = [...BLOCKS90.slice(1), 9_727_200];
  const v = windowView("90D", net90(days, blocks), null, null);
  assert.equal(v.ok, true);
  assert.equal(v.how.find((h) => h.term === "Window").text, "block 9,079,200 to 9,727,200, 90 days");
  assert.equal(v.how.find((h) => h.term === "Root gaps").text, "0 days over 10,000 τ unbooked");
  assert.equal(v.root, tao(BigInt(next.root) - BigInt(DAYS90[1].root)), "first to last block: no gap day in the window");
  assert.equal(v.root.toFixed(2), (195_081.58 + 1_234.5).toFixed(2));
  assert.ok(v.days.every((d) => d.root !== null && d.rootGap === undefined));
  // while 9,727,200 waits for the archive, the window a day earlier (Sep 16 in it, left out of the tile)
  const waiting = windowView("90D", net90(DAYS90, blocks), null, null);
  assert.equal(waiting.how.find((h) => h.term === "Newest day block").text, "9,727,200, not read yet");
  assert.equal(waiting.root.toFixed(2), "195081.58");
});

test("I1 two gap days are both left out and both named; a window that is not whole has no Root TAO", () => {
  // a second reconciliation: 20,000 τ onto root's pool at block 9,288,000 booked on neither counter
  const extra = BigInt(20_000) * T;
  const i0 = BLOCKS90.indexOf(9_288_000);
  const days = DAYS90.map((d, i) => (i < i0 ? d : { ...d, root: (BigInt(d.root) + extra).toString(), subnets: d.subnets.map((r) => (r[0] === 0 ? [0, null, r[2], r[3], (BigInt(r[4]) + extra).toString()] : r)) }));
  const v = windowView("90D", net90(days, BLOCKS90), null, null);
  // that whole day is left out: its own change and the 20,000 τ
  const own = tao(BigInt(DAYS90[i0].root) - BigInt(DAYS90[i0 - 1].root));
  assert.ok(Math.abs(v.root - (195_081.582702811 - own)) < 1e-6, `${v.root}`);
  const pair = tao(BigInt(days[i0].root) - BigInt(days[i0 - 1].root));
  assert.ok(Math.abs(pair - (own + 20_000)) < 1e-6);
  assert.equal(
    v.how.find((h) => h.term === "Root gaps").text,
    `2 days over 10,000 τ unbooked, left out: Sep 16 +168,020 τ, ${utcDay(days[i0].ts)} +${Math.round(pair).toLocaleString("en-US")} τ`,
  );
  const holed = windowView("90D", net90(DAYS90.filter((d) => d.block !== 9_504_000), BLOCKS90), null, null);
  assert.equal(holed.root, null);
  // no n/a tile (Dec 16, 2026): a tile without its number is left out
  assert.equal(stakeFlowTiles(holed, 150, 0.75).find((t) => t.short === "Root TAO"), undefined);
  assert.deepEqual(stakeFlowTiles(holed, 150, 0.75), []);
});

test("I1 the footer's Root TAO line says the gap days are left out, in 244 characters at most", () => {
  const d = FLOW_DEFINITIONS.find((x) => x.term === "Root TAO");
  assert.ok(d.text.length <= 244, `${d.text.length}`);
  assert.match(d.text, /30D and 90D leave out a day whose unbooked growth passes 10,000 τ \(a root gap\)\.$/);
  assert.ok(!/[–—]/.test(d.text));
});

// ---------- I4: Supply and halving's subs on one line on phones

test("I4 and R2 Supply: Inflation's sub has a phone form (3,600 τ a day under a 520 px body), the full one for screen readers", () => {
  const now = { block: 9_722_045, ts: Date.UTC(2026, 11, 14, 17, 20, 48), issuedTao: 11_830_008 };
  const tiles = supplyTiles(supplyView(null, now, 0.5));
  const infl = tiles.find((t) => t.label === "Yearly inflation");
  assert.equal(infl.sub, "3,600 τ minted a day");
  // fix round (R2): under 440 px of body it still wrapped from 440 to 460 (a three tile row's tile under 138 px wide,
  // windows 474 to 494 px wide); 520 leaves room, and four tiles in one row take it from 600 to 679 px of body
  assert.deepEqual(infl.subCompact, { text: "3,600 τ a day", under: 520 });
  const css = read("app/(swarm)/swarm/hub/charts-bittensor.css");
  const hide = "position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;";
  assert.ok(css.includes(`@container (max-width: 519px) {\n  .bt-supply .bt-v520 > .bt-vf { ${hide} }\n  .bt-supply .bt-v520 > .bt-vs { display: inline; }\n}`));
  assert.ok(css.includes(`@container (min-width: 600px) and (max-width: 679px) {\n  .bt-supply .tiles[data-n="4"] .bt-v520 > .bt-vf { ${hide} }\n  .bt-supply .tiles[data-n="4"] .bt-v520 > .bt-vs { display: inline; }\n}`));
  assert.match(css, /\.bt-supply \.tiles\[data-n="4"\] \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}\n@container \(max-width: 599px\)/, "four in one row from 600 px");
  assert.equal(supplyTiles(supplyView(null, now, 0)).find((t) => t.label === "Yearly inflation").subCompact, undefined);
  const live = read("app/(swarm)/swarm/hub/_components/charts/SupplyLive.tsx");
  assert.match(live, /sub: t\.sub === undefined \? undefined : phoneText\(t\.sub, t\.subCompact\)/);
  assert.match(read("app/(swarm)/swarm/hub/_components/charts/StatTiles.tsx"), /sub\?: ReactNode;/);
});

// ---------- I5: the footer's Bittensor definitions in the panels' order

test("I5 the footer's Bittensor lines follow the panels top to bottom, each panel's lines together", () => {
  const sec = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  // Jesus's order (Dec 16, 2026): TAO vs BTC is TAO price's BTC view, the subnets under the price, Stake flow and
  // Subnet shorts under Sum of subnet prices, Staking under Supply and halving, TAO DCA last
  const tags = ["<TaoPanel ", "<SubnetHeatmap ", 'id="screener"', "<SumPanel ", "<StakeFlowPanel ", "<ShortsPanel ", "<SupplyPanel ", "<StakingPanel ", "<EmissionPanel ", "<DeregPanel ", "<DcaPanel "];
  const at = tags.map((t) => sec.indexOf(t));
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), "the page's panel order");
  // each panel's lines, in the page's order. Fix round (R1): the subnets track's three lines (B4, branch taohub-chain,
  // SUBNET_EXTRA_DEFINITIONS) are each listed at their own panel, taken when present: a merge that appends them after
  // Registration cost fails here, one that puts each after its panel's line passes with no change to this test
  const SUBNETS_TRACK = new Set(["Subnet vol 24h", "Subnet gainers, losers", "Cost 100 τ"]);
  const panels = [
    // the section's panels by name (Dec 16, 2026, the group's first line, for search)
    ["Covers"],
    ["Source", "History", "Live"],
    // TAO price: its USD view's lines, then its BTC view's (TAO vs BTC's)
    ["TAO this month", "TAO record close", "50D and 200D avg", "TAO/BTC", "Ratio change", "TAO/BTC 200D avg", "Correlation 30D", "Volatility 30D"],
    ["Subnet heatmap", "Subnet gainers, losers"],
    ["Alpha price", "Liquidity", "Vol 24h", "Flow", "Vol/Cap", "τ or $", "Root Prop", "Cost 100 τ"],
    ["Sum of prices", "Subnet vol 24h"],
    ["Stake flow", "Chain flow", "Root TAO"],
    ["Subnet shorts", "Shorted value"],
    ["TAO issued", "Next halving", "Yearly inflation", "Net issued 30D", "Market cap", "Supply line", "Recount", "Root mint", "Schedule", "Minted value"],
    ["Root yield", "After inflation", "Root gate", "Staked", "Hold half of root", "Emission by role"],
    ["Emission share", "EMA"],
    ["Registration cost"],
    ["TAO DCA", "DCA value", "Lump sum"],
  ];
  const terms = bittensorDefinitions().map((d) => d.term);
  assert.equal(new Set(terms).size, terms.length, "each term once");
  const panelOf = new Map(panels.flatMap((g, k) => g.map((t) => [t, k])));
  for (const t of terms) assert.ok(panelOf.has(t), `"${t}" is in no panel's group here: add it to its panel's lines, in the page's order`);
  const expected = panels.flat().filter((t) => !SUBNETS_TRACK.has(t) || terms.includes(t));
  for (let i = 0; i < terms.length; i++) {
    assert.equal(terms[i], expected[i], `line ${i + 1} is "${terms[i]}", "${expected[i]}" belongs there: each panel's lines after the panel's before it`);
  }
  assert.equal(terms.length, expected.length);
  // 47 lines, then Supply and halving's four (Dec 15, 2026: the steps, the schedule and the $ view), less the TAO perp
  // panel's six (Dec 15, 2026: the panel was removed), then Subnet shorts' two (Dec 16, 2026), then Covers (Dec 16, 2026)
  assert.equal(expected.length - [...SUBNETS_TRACK].filter((t) => terms.includes(t)).length, 48, "this branch's 48 lines");
  // was: TAO this month, TAO DCA, the screener's lines, Staking, Supply, Stake flow, TAO record close ..., TAO perp last
  assert.ok(terms.indexOf("TAO record close") < terms.indexOf("TAO DCA"));
  assert.ok(terms.indexOf("Volatility 30D") < terms.indexOf("TAO issued"));
  assert.equal(terms.at(-1), "Lump sum", "TAO DCA's lines last, as its panel");
});

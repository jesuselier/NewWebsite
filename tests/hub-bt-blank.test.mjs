// Dec 14, 2026 (Jesus: "build them out"): the Subnet heatmap never shows a blank 1H or 4H (E1: keep the last
// good anchor while it fits its label, else hide the window), and its amounts in τ or $ (N4). The Subnet screener, whose
// columns these were, went on Dec 31, 2026.
// Fixture: the archive read of Dec 3, 2026 cut to 7 subnets (tests/fixtures/hub/bt-recent-2026-12-03.json).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { FLOWS_KEEP_BLOCKS, RECENT_SPANS, anchorTimes, hourAnchors, hourAt, keepAnchors, keepFlows, priceOf } from "../lib/hub/bittensorRecent.ts";
import {
  BLANK_HIDES,
  LAPSE_AHEAD_MS,
  flowDir,
  hiddenCols,
  moneyText,
  screenerItems,
} from "../lib/hub/bittensorScreener.ts";
import { subnetTiles } from "../lib/hub/charts/heatmap.ts";
import { liveScreenerItems } from "../lib/hub/live.ts";
import { compactUsd, sharePct, signedAmount, usdAmount, usdPrice } from "../lib/hub/format.ts";

const fx = JSON.parse(readFileSync(new URL("./fixtures/hub/bt-recent-2026-12-03.json", import.meta.url), "utf8"));
const recent = fx.recent;
const reg = new Map(fx.snapshot.subnets.map((s) => [s.netuid, s.registeredAt]));
const rows = fx.snapshot.subnets.map((s) => ({ ...s, emissionOn: true, started: true, ch7: 0.01, ch30: -0.2 }));
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const HOUR = 3_600_000;

/** The Dec 3 read with the 1H anchor's prices gone (its call failed twice), `ago` ms later than it was made. */
const failedH1 = (ago = 5 * 60_000) => ({
  ...recent,
  head: recent.head + Math.round(ago / 12_000),
  headTs: recent.headTs + ago,
  anchors: recent.anchors.map((a) => (a.key === "h1" ? { ...a, block: a.block + 25, ts: a.ts + ago, prices: null } : a)),
});

test("E1: the all-blank case: a 1H or 4H with no number on any subnet is hidden, never 7 empty cells", () => {
  const items = screenerItems({ rows, registeredAt: reg, recent, ids: null, month: null });
  assert.deepEqual(hiddenCols(items), [], "the Dec 3 read: every column has numbers");
  // the 1H anchor failed: every subnet's 1H reads n/a, so the column goes (4H and 1D stay)
  const noH1 = screenerItems({ rows, registeredAt: reg, recent: failedH1(), ids: null, month: null });
  assert.ok(noH1.every((r) => r.h1 === null));
  assert.deepEqual(hiddenCols(noH1), ["h1"]);
  // both short anchors gone: both columns; "new" everywhere is no number either
  assert.deepEqual(hiddenCols(noH1.map((r) => ({ ...r, h4: null }))), ["h1", "h4"]);
  assert.deepEqual(hiddenCols(noH1.map((r) => ({ ...r, h4: "new" }))), ["h1", "h4"]);
  // one number in the column keeps it (a missing price on some rows reads n/a in place, as before)
  assert.deepEqual(hiddenCols(noH1.map((r, i) => (i === 3 ? { ...r, h1: 0.004 } : r))), []);
  // only 1H and 4H hide: 1D is the default view and the flows' window; 1W and 1M come from the daily history
  assert.deepEqual([...BLANK_HIDES], ["h1", "h4"]);
  assert.deepEqual(hiddenCols(noH1.map((r) => ({ ...r, d1: null, w1: null, m1: null }))), ["h1"]);
  assert.deepEqual(hiddenCols([]), ["h1", "h4"], "no rows at all: nothing to show in either");
});

test("E1: the server hides a column whose anchor will not fit its label within 15 minutes", () => {
  const items = screenerItems({ rows, registeredAt: reg, recent, ids: null, month: null });
  const at = (min) => recent.headTs + min * 60_000;
  // the 1H's prices ten minutes apart since the anchor, as a page has them (hourAnchors)
  const anchorTs = { h1: at(-60), h4: at(-240), hour: [at(-50), at(-40), at(-30), at(-20), at(-10)] };
  // 15 minutes (35 while the page was made every half hour, Dec 28 to 30, 2026): the page's next refresh comes about 11
  // minutes after its render, so the look ahead covers a copy's whole time on screen
  assert.equal(LAPSE_AHEAD_MS, 15 * 60_000);
  assert.deepEqual(hiddenCols(items, anchorTs, at(5)), []);
  // the last of them 10 minutes before the read: a 1H for 90 minutes less that, so it shows up to 64 minutes on
  assert.deepEqual(hiddenCols(items, anchorTs, at(64)), []);
  assert.deepEqual(hiddenCols(items, anchorTs, at(66)), ["h1"]);
  // the anchor alone (no later prices): from 16 minutes on it would be over an hour and a half back before the next refresh
  assert.deepEqual(hiddenCols(items, { ...anchorTs, hour: undefined }, at(14)), []);
  assert.deepEqual(hiddenCols(items, { ...anchorTs, hour: undefined }, at(16)), ["h1"]);
  // 4H has 2 hours of room
  assert.deepEqual(hiddenCols(items, anchorTs, at(104)), ["h1"]);
  assert.deepEqual(hiddenCols(items, anchorTs, at(106)), ["h1", "h4"]);
  // no times (the browser's live rows): only the all-blank rule
  assert.deepEqual(hiddenCols(items, {}, at(600)), []);
});

test("the 1H's own prices: the reading nearest an hour before the rows, and the later ones the live price moves on to", () => {
  const now = recent.headTs;
  const own = recent.anchors.find((a) => a.key === "h1");
  const list = (f) => own.prices.map(([n, p]) => [n, p * f]);
  const reading = (min, f) => ({ block: recent.head - min * 5, ts: now - min * 60_000, prices: list(f) });
  // the archive's read is 20 minutes old: its anchor is 80 minutes before the rows' prices, a reading 62 minutes before
  const old = { ...recent, anchors: recent.anchors.map((a) => (a.key === "h1" ? { ...a, ts: now - 80 * 60_000, block: recent.head - 400 } : a)) };
  const readings = [reading(92, 0.7), reading(62, 0.9), reading(52, 0.95), reading(51, 0.96), reading(12, 1.1), reading(-3, 9)];
  const got = hourAnchors(old, readings, now);
  const h1 = got.recent.anchors.find((a) => a.key === "h1");
  assert.deepEqual([h1.block, h1.ts], [readings[1].block, readings[1].ts]);
  // the ones after it, never two within five minutes of each other, none from after the rows
  assert.deepEqual(got.hour.map((r) => r.ts), [readings[2].ts, readings[4].ts]);
  assert.equal(got.recent.anchors.find((a) => a.key === "h4"), old.anchors.find((a) => a.key === "h4"), "4H and 1D stay the archive's");
  // no reading and an anchor too old: as it was
  const none = { ...recent, anchors: recent.anchors.map((a) => (a.key === "h1" ? { ...a, ts: now - 100 * 60_000 } : a)) };
  assert.deepEqual(hourAnchors(none, [], now), { recent: none, hour: [] });

  // the rows measure from it, and carry the later prices; live, 45 minutes on, the 1H is measured from the reading 12
  // minutes before the page (57 minutes back), not from one an hour and 47 minutes old
  const times = { ...anchorTimes(got.recent), hour: got.hour.map((r) => r.ts) };
  const items = screenerItems({ rows, registeredAt: reg, recent: got.recent, ids: null, month: null, hour: got.hour, priceTs: now });
  const row = items.find((r) => typeof r.h1 === "number" && r.hs);
  assert.equal(row.hs.length, 2);
  assert.deepEqual(hourAt(times, now), { i: -1, ts: readings[1].ts });
  assert.deepEqual(hourAt(times, now + 45 * 60_000), { i: 1, ts: readings[4].ts });
  const bt = { t: now + 45 * 60_000, block: recent.head + 225, prices: new Map(items.map((r) => [r.netuid, r.priceTao * 1.21])), list: [] };
  const live = liveScreenerItems(items, recent.head, bt, times).find((r) => r.netuid === row.netuid);
  const then = priceOf(own.prices, row.netuid) * 1.1;
  assert.ok(Math.abs(live.h1 - ((row.priceTao * 1.21) / then - 1)) < 1e-6, `${live.h1}`);
});

test("flows that were too slow take the last good ones for three hours, with their own blocks; a hidden window stays hidden", () => {
  const good = { head: recent.head, from: { block: recent.head - 7_200, ts: recent.headTs - 24 * HOUR }, week: { block: recent.head - 50_400, ts: recent.headTs - 7 * 24 * HOUR }, flowOk: { d1: true, w1: true }, rows: [[64, 5_120.5, 0.4, 12.5, -80]] };
  const missed = { ...recent, head: recent.head + 150, flows: null };
  const kept = keepFlows(missed, good);
  assert.equal(kept.flows, good, "as they were read, down to the blocks they name");
  assert.deepEqual([kept.head, kept.prices], [missed.head, missed.prices], "the rest is this read's own");
  // one window without its first block is a miss too
  assert.equal(keepFlows({ ...missed, flows: { ...good, week: null } }, good).flows, good);
  // read: never replaced, not even where the pool check hid a window
  const hidden = { ...missed, flows: { ...good, flowOk: { d1: false, w1: false } } };
  assert.equal(keepFlows(hidden, good), hidden);
  // too old, from a later block, half read themselves, or none: the read as it is
  assert.equal(FLOWS_KEEP_BLOCKS, 900);
  const late = { ...missed, head: good.head + 901 };
  assert.equal(keepFlows(late, good), late);
  const before = { ...missed, head: good.head - 1 };
  assert.equal(keepFlows(before, good), before);
  assert.equal(keepFlows(missed, { ...good, from: null }), missed);
  assert.equal(keepFlows(missed, null), missed);
  const src = read("lib/hub/sources-subnets.ts");
  assert.match(src, /if \(!wholeFlows\(data\.flows\)\) data = keepFlows\(data, await storedFlows\(\)\);/);
  assert.match(src, /if \(wholeFlows\(built\.data\.flows\)\) await putReady\(/, "only what this read brought itself is kept for others");
});

test("E1: the last good anchor stands in while it fits its label, marked kept, with its own block and time", () => {
  const fresh = failedH1(5 * 60_000);
  const kept = keepAnchors(fresh, recent);
  const h1 = kept.anchors.find((a) => a.key === "h1");
  const old = recent.anchors.find((a) => a.key === "h1");
  assert.equal(h1.kept, true);
  assert.deepEqual([h1.block, h1.ts, h1.prices], [old.block, old.ts, old.prices]);
  assert.equal(kept.headTs - h1.ts, HOUR + 5 * 60_000, "1 hour 5 minutes before the new head: still a 1H");
  // the rows measure 1H from it again: no blank column
  const items = screenerItems({ rows, registeredAt: reg, recent: kept, ids: null, month: null });
  assert.ok(items.some((r) => typeof r.h1 === "number"));
  assert.deepEqual(hiddenCols(items), []);
  // the other anchors and the flows are this read's own
  assert.equal(kept.anchors.find((a) => a.key === "d1"), fresh.anchors.find((a) => a.key === "d1"));
  assert.equal(kept.head, fresh.head);
  // after 35 minutes of failed reads the old anchor is 1 hour 35 minutes back: past 1.5 hours, not kept, the column hides
  const late = keepAnchors(failedH1(35 * 60_000), recent);
  assert.equal(late.anchors.find((a) => a.key === "h1").prices, null);
  assert.deepEqual(hiddenCols(screenerItems({ rows, registeredAt: reg, recent: late, ids: null, month: null })), ["h1"]);
  // nothing missing, no earlier read, an earlier read without that anchor's prices: the fresh read as it is
  assert.equal(keepAnchors(recent, recent), recent);
  assert.equal(keepAnchors(fresh, null), fresh);
  const noPrev = { ...recent, anchors: recent.anchors.map((a) => (a.key === "h1" ? { ...a, prices: null } : a)) };
  assert.equal(keepAnchors(fresh, noPrev), fresh);
  // an earlier anchor at or after this head never stands in
  assert.equal(keepAnchors({ ...fresh, head: old.block }, recent).anchors[0].prices, null);
  assert.deepEqual(RECENT_SPANS.map((s) => s.key), ["h1", "h4", "d1"]);
});

test("E1: live prices past the 1H anchor's span turn the column n/a everywhere; the browser hides it too", () => {
  const items = screenerItems({ rows, registeredAt: reg, recent, ids: null, month: null });
  const anchors = { h1: recent.headTs - HOUR, h4: recent.headTs - 4 * HOUR, d1: recent.headTs - 24 * HOUR };
  const list = recent.prices.map(([n, p]) => [n, p * 1.01]);
  const at = (t) => liveScreenerItems(items, recent.head, { t, block: recent.head + 10, prices: new Map(list), list }, anchors);
  assert.deepEqual(hiddenCols(at(recent.headTs + 20 * 60_000)), []);
  assert.deepEqual(hiddenCols(at(recent.headTs + 40 * 60_000)), ["h1"]);
});

test("E1: a hidden window leaves the subnet heatmap's tooltips too", () => {
  const items = screenerItems({ rows, registeredAt: reg, recent, ids: null, month: null });
  const rowsOf = (hidden) => subnetTiles(items, "1d", [], undefined, hidden)[0].tip.rows.map((r) => r.a);
  assert.deepEqual(rowsOf([]), ["1H", "1D", "1W", "Market cap", "Price"]);
  assert.deepEqual(rowsOf(["1h"]), ["1D", "1W", "Market cap", "Price"]);
  // the server's rule and the browser's are one: the heatmap leaves out its 1H button
  const heat = read("app/(swarm)/swarm/hub/_components/charts/Heatmap.tsx");
  assert.match(heat, /const h1Off = hide\.includes\("h1"\) \|\| hiddenCols\(items\)\.includes\("h1"\);/);
  assert.match(heat, /options=\{windows\.map\(/);
  const data = read("app/(swarm)/swarm/hub/_components/screenerData.ts");
  assert.match(data, /hiddenCols\(items, anchors, snapshot \? snapshot\.ts : null\)/);
  assert.match(data, /flowOn\.d1 \? \[\] : \(\["flow1d"\] as const\)/);
  // the server keeps the last good read for step 2, under a new cache key for the new shape
  const src = read("lib/hub/sources-subnets.ts");
  assert.match(src, /keepAnchors\(built\.data, prev\)/);
  // v4 since Dec 14, 2026 (chain track B3: each window's chain flow and root change, lib/hub/subnetFlows.ts WindowSums);
  // v5 since Dec 16, 2026 (each window's subnets left out by the pool check, one by one); v6 the same day (the pool
  // check a guard on the counters: each window's counts, the subnets counted although their pool missed, and those
  // with a Lending position on the books); v7 the same day (a miss up to 1 TAO counts: no v6 entry's lists shown); v8
  // the open shorts' books; v9 since Dec 17, 2026 (runtime 508's pool tax added back: no v8 entry, its 1D and 7D
  // hidden by the tax, is shown)
  assert.match(src, /\["hub-bt-recent-v9"\]/);
  assert.ok(!/hub-bt-recent-v[2345678]"\]/.test(src));
});

test("τ or $: each amount in TAO or at the TAO price, with the hub's own formats", () => {
  // SN51 on Dec 3 (0.1094 τ, 716K τ market cap) at $286.62 a TAO
  const px = 286.62;
  assert.equal(moneyText("priceTao", 0.109367616, null), "0.1094");
  assert.equal(moneyText("priceTao", 0.109367616, px), usdPrice(0.109367616 * px));
  assert.equal(moneyText("priceTao", 0.109367616, px), "$31.35");
  assert.equal(moneyText("marketCapTao", 715799.8742884719, null), "716K");
  assert.equal(moneyText("marketCapTao", 715799.8742884719, px), "$205M");
  assert.equal(moneyText("poolTao", 185_211.100209164, px), compactUsd(185_211.100209164 * px));
  assert.equal(moneyText("vol24h", 0.0037, null), "<0.01");
  assert.equal(moneyText("vol24h", 0.00001, px), "<$0.01");
  assert.equal(moneyText("vol24h", 5432.59, px), "$1.56M");
  assert.equal(moneyText("flow1d", -674.18, null), "-674");
  assert.equal(moneyText("flow1d", -674.18, px), "-$193K");
  assert.equal(moneyText("flow1d", 750.78, px), "+$215K");
  // no price (or a broken one): TAO, never a made-up dollar figure
  for (const bad of [0, -1, Number.NaN, null]) assert.equal(moneyText("marketCapTao", 715799.87, bad), "716K");
  assert.equal(moneyText("priceTao", null, px), "n/a");
  // the sign and its colour agree
  assert.deepEqual([flowDir(1), flowDir(-0.001), flowDir(0)], ["up", "down", "flat"]);
});

test("format: signed amounts and dollar amounts never read 0 when they are not", () => {
  assert.equal(signedAmount(2093.5), "+2.09K");
  assert.equal(signedAmount(-365), "-365");
  assert.equal(signedAmount(-4680.5), "-4.68K");
  assert.equal(signedAmount(0.0001), "+<0.01");
  assert.equal(signedAmount(-0.0001), "-<0.01");
  assert.equal(signedAmount(0), "0.00");
  assert.equal(signedAmount(52_100, true), "+$52.1K");
  assert.equal(signedAmount(-0.001, true), "-<$0.01");
  assert.equal(signedAmount(0, true), "$0.00");
  assert.equal(signedAmount(null), "n/a");
  assert.equal(usdAmount(0.004), "<$0.01");
  assert.equal(usdAmount(0), "$0.00");
  assert.equal(usdAmount(1_560_000), "$1.56M");
  // no dashes but the minus sign
  for (const t of [signedAmount(-1), signedAmount(-1, true)]) assert.ok(!/[‒-―]/.test(t));
});

test("τ or $: one choice for the whole site, dollars until the reader says otherwise (Dec 29, 2026), kept in try/catch", () => {
  for (const f of ["SubnetDetail.tsx", "charts/Heatmap.tsx", "charts/MoneyFlow.tsx"]) assert.match(read(`app/(swarm)/swarm/hub/_components/${f}`), /import \{ (?:setUnit, )?useUnit \} from "(?:\.\.\/)+subnets\/_components\/unit";/, f);
  const store = read("app/(swarm)/swarm/subnets/_components/unit.ts");
  // every localStorage read and write inside try/catch; the server and hydration render dollars
  const uses = [...store.matchAll(/localStorage/g)].filter((u) => !/^\s*\/\//.test(store.slice(store.lastIndexOf("\n", u.index) + 1, u.index)));
  assert.equal(uses.length, 2, "one read, one write");
  for (const u of uses) {
    const before = store.slice(0, u.index);
    assert.ok(before.lastIndexOf("try {") > before.lastIndexOf("} catch"), "inside a try block");
  }
  assert.match(store, /\(\) => "usd" as Unit,/);
  // the page passes its own TAO price, apart from the Emission share input (which can be missing)
  const section = read("app/(swarm)/swarm/hub/_components/BittensorSection.tsx");
  assert.match(section, /const taoUsd: TaoUsd \| null = tao && tao\.usd > 0 \? \{ px: Number\(tao\.usd\.toPrecision\(6\)\), at: usdAt \} : null;/);
  assert.match(section, /<SubnetHeatmap rows=\{rows\} [^\n]* taoUsd=\{taoUsd\} base=\{props\.subnetsHref\} /);
  // the detail shows both: τ values with their $ under them
  const detail = read("app/(swarm)/swarm/hub/_components/SubnetDetail.tsx");
  assert.match(detail, /sub: inUsd\(item\.priceTao, usdPrice\)/);
  assert.match(detail, /sub: inUsd\(item\.marketCapTao, compactUsd\)/);
  // a subnet switched off or not started reads "0%" with why under it, never the table's "not started" in the value,
  // which printed over Root Prop in the split tile (Dec 14, 2026 final review); keys short enough for a 61 px column
  assert.match(detail, /value: !on \? "0%" : item\.emissionShare === null \? null : emissionCell\(item\),/);
  assert.match(detail, /sub: !item\.emissionOn \? "off" : !item\.started \? "not started" : undefined,/);
  assert.ok(!/key: "Market cap"|key: `\$\{label\} change`/.test(detail), "no key wider than a 61 px column");
  // five across, the split values are 16 px
  assert.match(read("app/(swarm)/swarm/hub/charts-heatmap.css"), /\.hm \.hm-d \.scr-d \.tiles\[data-n="5"\] \.tile-cv \{ font-size: 16px; \}/);
});

test("a subnet's detail shows at most five tiles (the hub's cap; the Dec 14 build had ten)", () => {
  const src = readFileSync(new URL("../app/(swarm)/swarm/hub/_components/SubnetDetail.tsx", import.meta.url), "utf8");
  const sf = ts.createSourceFile("SubnetDetail.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let arr = null;
  const walk = (n) => {
    if (ts.isVariableDeclaration(n) && n.name.getText(sf) === "tiles" && n.initializer && ts.isArrayLiteralExpression(n.initializer)) arr = n.initializer;
    ts.forEachChild(n, walk);
  };
  walk(sf);
  assert.ok(arr, "const tiles = [...]");
  // the price, three split tiles, then the stake flow: one split tile for both windows or one plain tile for one (a spread)
  const fixed = arr.elements.filter((e) => !ts.isSpreadElement(e));
  const spreads = arr.elements.filter((e) => ts.isSpreadElement(e));
  assert.equal(fixed.length, 4);
  assert.equal(spreads.length, 1);
  assert.match(spreads[0].getText(sf), /flows\.length > 1\s*\?\s*\[\{ label: "Stake flow", cols: flows, value: undefined \}\]\s*:\s*flows\.map/);
  assert.ok(src.includes("<StatTiles items={tiles} />"));
  // B4 (Dec 15, 2026): every split tile has at most four columns (stat-tiles.css --cols; a spread counts as the most it
  // can add): Market cap and liquidity has three with Cost 100τ, the stake flow two
  const prop = (o, name) => o.properties.find((p) => p.name && p.name.getText(sf) === name);
  const most = (e) => {
    if (!ts.isSpreadElement(e)) return 1;
    const t = e.expression.getText(sf);
    // `cost === null ? [] : [{ ... }]` or, for Root Prop (final review fixes, Dec 15, 2026), `rootPropCell(item) === "" ?
    // [] : [{ ... }]`: one at most
    const m = /^\(?(?:cost === null|rootPropCell\(item\) === "") \? \[\] : \[\{[^\]]*\}\]\)?$/s.exec(t);
    assert.ok(m, `a spread column of a known size: ${t}`);
    return 1;
  };
  const counts = fixed.map((e) => {
    const cols = prop(e, "cols");
    return cols && ts.isArrayLiteralExpression(cols.initializer) ? cols.initializer.elements.reduce((n, c) => n + most(c), 0) : 0;
  });
  assert.deepEqual(counts, [0, 3, 2, 2]);
  assert.match(src, /const flows = \[\.\.\.\(flowOn\.d1[^\n]*\[flowCol\("Flow 1D", item\.flow1d\)\][^\n]*\.\.\.\(flowOn\.w1[^\n]*\[flowCol\("Flow 7D", item\.flow7d\)\]/);
  // the cost column: the snapshot's own 100 τ cost, left out (never n/a) where the pool cannot be priced, and the detail
  // takes its wider layout only then
  assert.ok(src.includes("const cost = item.tc ? item.tc[COST_SIZES.indexOf(COST_SIZE)] : null;"));
  assert.ok(src.includes("...(cost === null ? [] : [{ key: `Cost ${COST_SIZE}\\u00a0τ`, value: sharePct(cost) }]),"));
  assert.ok(src.includes('className={cost === null ? "scr-d" : "scr-d scr-d3"}'));
  for (const [file, scope, any] of [["charts-heatmap.css", ".hm .hm-d .scr-d.scr-d3", "@container "]]) {
    const css = read(`app/(swarm)/swarm/hub/${file}`);
    const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // five across with the second tile half again as wide; on phones the first two take a row each
    assert.match(css, new RegExp(`${esc(any)}\\(min-width: 1040px\\) \\{\\s*${esc(scope)} \\.tiles\\[data-n="5"\\] \\{ grid-template-columns: minmax\\(0, 1fr\\) minmax\\(0, 1\\.5fr\\) repeat\\(3, minmax\\(0, 1fr\\)\\); \\}`));
    assert.ok(css.includes(`${scope} .tiles > .tile:nth-child(2) { grid-column: span 4; }`), file);
    assert.ok(css.includes(`${scope} .tiles > .tile:nth-child(-n + 2) { grid-column: 1 / -1; }`), file);
  }
});

test("B4: a detail's Cost 100τ column shows a priced pool's cost and is absent for one that cannot be priced", () => {
  const slip = JSON.parse(readFileSync(new URL("./fixtures/hub/bt-slip-2026-12-14.json", import.meta.url), "utf8"));
  const p = slip.pools[0];
  const base = { name: "x", marketCapTao: 1_000, emissionShare: null, emissionOn: true, started: true };
  const priced = { netuid: p.netuid, priceTao: Number(p.priceRao) / 1e9, poolTao: Number(p.taoInRao) / 1e9, alphaInTao: Number(p.alphaInRao) / 1e9, feeRate: p.feeRate, ...base };
  const [a, b] = screenerItems({ rows: [priced, { ...priced, netuid: 2, alphaInTao: undefined, feeRate: undefined }], registeredAt: null, recent: null, ids: null, month: null });
  assert.equal(sharePct(a.tc[1]), "0.10%");
  assert.equal(b.tc, undefined);
  // the live price never changes it: the live rows carry the snapshot's numbers
  const live = liveScreenerItems([a, b], 100, { t: Date.now(), block: 101, prices: new Map([[64, 0.06], [2, 0.06]]), list: [] });
  assert.equal(live[0].priceTao, 0.06);
  assert.deepEqual(live[0].tc, a.tc);
  assert.equal(live[1].tc, undefined);
});

// The heatmaps' layout (lib/hub/charts/heatmap.ts) on real data: CoinPaprika's top 100 coins of Dec 4, 2026 (the
// market fixture through pickMarket) and the 132 subnets of block 9,645,845 (the screener's rows). The scale's steps,
// the tiles, their labels and logos, the legend, the hits in rank order, the phones' "Other N" tile (laid out last,
// in the bottom right corner, filled by its tiles' weighted change), the stat tiles and the table rows.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { EXCLUDED_TAGS, parseTagCoins, parseTickers, pickMarket } from "../lib/hub/market.ts";
import {
  MARKET_STEPS,
  OTHER_KEY,
  OTHER_SIDE,
  PHONE_SIDE,
  SUBNET_STEPS,
  TOP_MOVER_MIN_TAO,
  heatHeights,
  heatStep,
  heatSummary,
  keepCount,
  labelWidth,
  layoutHeatmap,
  marketAnswer,
  marketOtherWords,
  marketStats,
  marketTable,
  marketTiles,
  stepLabel,
  stepValues,
  subnetAnswer,
  subnetOtherWords,
  subnetStats,
  subnetTable,
  subnetTiles,
  tileLines,
  uniqueSymbols,
  weightedLabel,
} from "../lib/hub/charts/heatmap.ts";
import { signedPct } from "../lib/hub/format.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const RAW_TAGS = JSON.parse(readFileSync(fx("market-tags-2026-12-04.json"), "utf8"));
const TAGS = Object.fromEntries(Object.keys(EXCLUDED_TAGS).map((t) => [t, parseTagCoins(RAW_TAGS[t])]));
const COINS = pickMarket(parseTickers(JSON.parse(gunzipSync(readFileSync(fx("market-tickers-2026-12-04.json.gz"))).toString("utf8"))), TAGS).coins;
const SUBNETS = JSON.parse(readFileSync(fx("bt-heatmap-items-2026-12-04.json"), "utf8")).items.map((s) => ({ ...s, priceTao: null }));
const OPTS = { steps: MARKET_STEPS, caption: "24H change" };

/** Every node, groups opened. */
const flat = (nodes) => nodes.flatMap((n) => (n.t === "g" ? [n, ...flat(n.kids)] : [n]));
const texts = (model) => flat(model.nodes).filter((n) => n.t === "text");

test("the scale: 7 steps, the nearest one wins, clamped at the ends, n/a for no reading", () => {
  assert.deepEqual(stepValues(MARKET_STEPS).map(stepLabel), ["-13%", "-8%", "-3%", "0%", "+3%", "+8%", "+13%"]);
  assert.deepEqual(stepValues(SUBNET_STEPS["1h"]).map(stepLabel), ["-2%", "-1%", "-0.4%", "0%", "+0.4%", "+1%", "+2%"]);
  assert.deepEqual(stepValues(SUBNET_STEPS["1d"]).map(stepLabel), ["-15%", "-8%", "-3%", "0%", "+3%", "+8%", "+15%"]);
  assert.deepEqual(stepValues(SUBNET_STEPS["1w"]).map(stepLabel), ["-40%", "-20%", "-8%", "0%", "+8%", "+20%", "+40%"]);
  const cases = [
    [0, 3],
    [0.0149, 3],
    [0.015, 4],
    [0.0549, 4],
    [0.055, 5],
    [0.1049, 5],
    [0.1051, 6],
    [0.13, 6],
    [3.5, 6],
    [-0.0149, 3],
    [-0.015, 2],
    [-0.055, 1],
    [-0.1051, 0],
    [-0.99, 0],
  ];
  for (const [x, step] of cases) assert.equal(heatStep(x, MARKET_STEPS), step, String(x));
  for (const x of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(heatStep(x, MARKET_STEPS), null);
  // BTC's -11.89% on Dec 4 takes the largest fall's colour, ETH's -4.12% the -3% step
  assert.equal(heatStep(COINS[0].ch24h, MARKET_STEPS), 0);
  assert.equal(heatStep(COINS[1].ch24h, MARKET_STEPS), 2);
});

test("label tiers: big tiles a logo, line and change; then a small logo; then the line; then the logo alone; else nothing", () => {
  const t = { label: "BTC", change: -0.1189 };
  assert.deepEqual(tileLines(t, 568, 384), { f: 28, fc: 15, fn: 15, logo: 34, name: "", label: true, change: "-11.9%", pad: 6 });
  const sn = tileLines({ label: "SN51", name: "lium.io", change: 0.012 }, 240, 160);
  assert.ok(sn.logo > 0 && sn.name === "lium.io" && sn.change === "+1.2%", JSON.stringify(sn));
  // a mid tile: a small logo over its line and change
  assert.deepEqual(tileLines(t, 56, 60), { f: 13, fc: 11, fn: 11, logo: 18, name: "", label: true, change: "-11.9%", pad: 6 });
  // a smaller tile: the line and the change at no decimals when one decimal does not fit
  assert.deepEqual(tileLines(t, 40, 40), { f: 11, fc: 11, fn: 11, logo: 0, name: "", label: true, change: "-12%", pad: 5 });
  // a thin or small tile: the line alone
  assert.deepEqual(tileLines(t, 300, 24), { f: 11, fc: 0, fn: 0, logo: 0, name: "", label: true, change: "", pad: 3 });
  assert.deepEqual(tileLines(t, 30, 30), { f: 11, fc: 0, fn: 0, logo: 0, name: "", label: true, change: "", pad: 3 });
  // no room for the line: the logo alone (12 to 24 px); a tile too small even for that shows nothing
  assert.deepEqual(tileLines(t, 20, 20), { f: 0, fc: 0, fn: 0, logo: 16, name: "", label: false, change: "", pad: 2 });
  assert.equal(tileLines(t, 14, 14), null);
  // a long symbol never overflows: the tile gets a smaller size, its logo alone, or nothing
  const long = tileLines({ label: "PIEVERSE", change: -0.05 }, 60, 50);
  assert.ok(!long || !long.label || labelWidth("PIEVERSE", long.f) <= 60 - 2 * long.pad, JSON.stringify(long));
  // CJK symbols count as wide glyphs
  assert.equal(labelWidth("币安人生", 10), 40);
  assert.equal(labelWidth("BTC", 10), 21);
  assert.equal(labelWidth("-11.9%", 10), 35);
});

test("crypto heatmap, desktop: 100 tiles by 24h volume, hits in rank order, every tile and label inside, the legend under them", () => {
  for (const width of [1000, 760]) {
    const m = layoutHeatmap(marketTiles(COINS, "vol"), width, { ...OPTS, merge: false, otherWords: marketOtherWords("vol") });
    assert.equal(m.w, width);
    assert.equal(m.h, 420);
    assert.deepEqual(heatHeights(width), { tiles: 384, legend: 36 });
    assert.equal(m.hitMode, "box");
    assert.equal(m.hits.length, 100);
    assert.equal(m.other, null);
    assert.deepEqual(m.keys, COINS.map((c) => c.id), "keyboard order is rank order");
    assert.deepEqual(m.hits.map((h) => h.key), m.keys);
    // the hits tile the plot exactly
    const area = m.hits.reduce((s, h) => s + h.w * h.h, 0);
    assert.ok(Math.abs(area - width * 384) < width * 384 * 0.002, String(area));
    for (const h of m.hits) assert.ok(h.x >= -0.05 && h.y >= -0.05 && h.x + h.w <= width + 0.05 && h.y + h.h <= 384.05, JSON.stringify(h));
    // every tile is one group keyed by its coin; fills are classes only
    const groups = m.nodes.filter((n) => n.t === "g");
    assert.equal(groups.length, 100);
    for (const g of groups) assert.match(g.kids[0].c, /^hm-t hm-(s[0-6]|na)$/);
    // labels sit inside their tile's padding (by the generous width estimate) and are clipped to it; logos inside too
    const byKey = new Map(marketTiles(COINS, "vol").map((t) => [t.key, t]));
    for (const g of groups.filter((x) => x.kids.length > 1)) {
      const hit = m.hits.find((h) => h.key === g.k);
      const { pad } = tileLines(byKey.get(g.k), hit.w, hit.h);
      assert.ok(g.clip && m.clips.some((c) => c.id === g.clip));
      for (const t of g.kids.slice(1)) {
        const size = Number(/hm-f(\d+)/.exec(t.c)[1]);
        assert.ok(labelWidth(t.s, size) <= hit.w - 2 * pad + 0.5, `${t.s} in ${hit.w}`);
        assert.ok(t.y > hit.y && t.y < hit.y + hit.h, `${t.s} y`);
      }
    }
    for (const l of m.logos) {
      const hit = m.hits.find((h) => h.key === l.key);
      assert.ok(l.x >= hit.x && l.y >= hit.y && l.x + l.s <= hit.x + hit.w + 0.1 && l.y + l.s <= hit.y + hit.h + 0.1, l.key);
    }
    // BTC is the largest tile: logo, symbol, change
    const btc = groups.find((g) => g.k === "btc-bitcoin");
    assert.deepEqual(btc.kids.slice(1).map((t) => t.s), ["BTC", "-11.9%"]);
    assert.ok(m.logos.some((l) => l.key === "btc-bitcoin" && l.s === 34));
    // the legend: caption and 7 swatches over their values, under the tiles
    const legend = m.nodes.filter((n) => n.t === "rect" && /^hm-k /.test(n.c));
    assert.equal(legend.length, 7);
    for (const r of legend) assert.ok(r.y >= 384 && r.y + r.h <= m.h);
    assert.deepEqual(m.nodes.filter((n) => n.t === "text" && n.c === "t-tick").map((t) => t.s), ["-13%", "-8%", "-3%", "0%", "+3%", "+8%", "+13%"]);
    assert.ok(m.nodes.some((n) => n.t === "text" && n.c === "t-cap" && n.s === "24H change"));
  }
  // what the desktop shows on Dec 4: 19 tiles labelled by volume, 25 with a logo (with the line, or alone)
  const m = layoutHeatmap(marketTiles(COINS, "vol"), 1000, OPTS);
  assert.equal(texts(m).filter((t) => /hm-l/.test(t.c)).length, 19);
  assert.equal(m.logos.length, 25);
  // the same tiles by market cap: rank order still, different areas
  const cap = layoutHeatmap(marketTiles(COINS, "cap"), 1000, OPTS);
  assert.deepEqual(cap.keys, m.keys);
  assert.notDeepEqual(cap.hits[1], m.hits[1]);
});

test("phones: tiles too small to see merge into Other N, laid out last in the bottom right, filled by their weighted change", () => {
  for (const width of [288, 324, 358]) {
    for (const by of ["vol", "cap"]) {
      const tiles = marketTiles(COINS, by);
      const m = layoutHeatmap(tiles, width, { ...OPTS, merge: true, otherWords: marketOtherWords(by) });
      assert.equal(m.h, 520);
      const th = heatHeights(width).tiles;
      assert.ok(m.other && m.other.count > 0);
      assert.equal(m.hits.length + m.other.count - 1, 100);
      assert.equal(m.other.index, m.hits.length - 1);
      assert.equal(m.keys.at(-1), OTHER_KEY, "last in keyboard order");
      // every kept tile at least PHONE_SIDE on its short side, Other at least OTHER_SIDE, in the bottom right corner
      for (const h of m.hits.slice(0, -1)) assert.ok(h.w >= PHONE_SIDE && h.h >= PHONE_SIDE, JSON.stringify(h));
      const o = m.hits.at(-1);
      assert.ok(o.w >= OTHER_SIDE && o.h >= OTHER_SIDE, JSON.stringify(o));
      assert.ok(Math.abs(o.x + o.w - width) < 0.11 && Math.abs(o.y + o.h - th) < 0.11, `${width} ${by}: ${JSON.stringify(o)}`);
      // the kept tiles are the largest, in rank order
      const kept = m.keys.slice(0, -1);
      const size = (c) => (by === "vol" ? c.vol : c.cap);
      const largest = [...COINS].sort((a, b) => size(b) - size(a)).slice(0, kept.length).map((c) => c.id);
      assert.deepEqual([...kept].sort(), [...largest].sort());
      assert.deepEqual(kept, COINS.filter((c) => kept.includes(c.id)).map((c) => c.id));
      // Other: the merged coins' size weighted change, as its fill and in its tooltip, inside a thin inner edge
      const merged = COINS.filter((c) => !kept.includes(c.id));
      const weighted = merged.reduce((s, c) => s + size(c) * c.ch24h, 0) / merged.reduce((s, c) => s + size(c), 0);
      assert.ok(Math.abs(m.other.change - weighted) < 1e-12);
      const g = m.nodes.find((n) => n.t === "g" && n.k === OTHER_KEY);
      assert.equal(g.kids[0].c, `hm-t hm-s${heatStep(weighted, MARKET_STEPS)} hm-o`);
      assert.equal(g.kids[1].c, "hm-ob");
      assert.ok(g.kids.slice(2).some((t) => /^Other/.test(t.s)), "labelled Other");
      assert.deepEqual(o.tip.value, `Other ${m.other.count}`);
      assert.deepEqual(o.tip.rows[1], { a: `24H, ${weightedLabel(by).toLowerCase()}`, b: signedPct(weighted, 2) });
      assert.ok(!m.logos.some((l) => l.key === OTHER_KEY), "never a logo on Other");
    }
  }
  // Dec 4 at 324 px by volume: 30 coins of their own and Other 70 at -5.57%
  const m = layoutHeatmap(marketTiles(COINS, "vol"), 324, { ...OPTS, merge: true, otherWords: marketOtherWords("vol") });
  assert.deepEqual([m.hits.length - 1, m.other.count, signedPct(m.other.change, 2)], [30, 70, "-5.57%"]);
  assert.deepEqual(m.hits.at(-1).tip.rows[0], { a: "Volume 24H", b: "$2.44B" });
  // subnets at 324 px: 103 of their own and Other 29
  const sn = layoutHeatmap(subnetTiles(SUBNETS, "1d"), 324, { steps: SUBNET_STEPS["1d"], caption: "1D change", merge: true, otherWords: subnetOtherWords("1d") });
  assert.deepEqual([sn.hits.length - 1, sn.other.count], [103, 29]);
  for (const h of sn.hits.slice(0, -1)) assert.ok(h.w >= PHONE_SIDE && h.h >= PHONE_SIDE);
  assert.ok(sn.hits.at(-1).w >= OTHER_SIDE && sn.hits.at(-1).h >= OTHER_SIDE);
  assert.deepEqual(sn.hits.at(-1).tip.rows, [
    { a: "Market cap", b: "59.3K τ" },
    { a: "1D, cap weighted", b: "-2.17%" },
  ]);
  // without merge (a phone that asks for every tile) all 100 are drawn
  assert.equal(layoutHeatmap(marketTiles(COINS, "vol"), 324, OPTS).hits.length, 100);
  // keepCount: all tiles when they can all be seen; the merged tile needs room of its own
  assert.equal(keepCount([1, 1, 1, 1], { x: 0, y: 0, w: 200, h: 200 }), 4);
  assert.equal(keepCount([1000, 1, 1, 1], { x: 0, y: 0, w: 200, h: 200 }), 1);
});

test("crypto heatmap: tooltips, table rows and tiles from the same numbers", () => {
  const tiles = marketTiles(COINS, "vol");
  assert.deepEqual(tiles[0].tip, {
    value: "BTC $52,262",
    name: "Bitcoin",
    rows: [
      { a: "24H", b: "-11.89%" },
      { a: "1H", b: "+0.09%" },
      { a: "7D", b: "-14.79%" },
      { a: "Volume 24H", b: "$66.4B" },
      { a: "Market cap", b: "$1.05T" },
    ],
  });
  // the table: the coin (symbol, its name read aloud and shown where there is room), 24H, volume, cap, price
  const rows = marketTable(COINS);
  assert.equal(rows.length, 100);
  assert.deepEqual(rows[0], [{ text: "BTC", extra: "Bitcoin" }, "-11.89%", "66.4B", "1.05T", "52,262"]);
  assert.deepEqual(rows[1], [{ text: "ETH", extra: "Ethereum" }, "-4.12%", "23.5B", "195B", "1,594"]);
  // the stat tiles: weighted by the size the map shows
  const st = marketStats(COINS);
  assert.equal(st.up, 12);
  assert.equal(st.known, 100);
  assert.ok(Math.abs(st.weighted - -0.0792561) < 1e-6);
  assert.deepEqual(st.top, { sym: "STRK", change: 0.330099983215332 });
  assert.ok(Math.abs(marketStats(COINS, "cap").weighted - -0.0936832) < 1e-6);
  assert.deepEqual([weightedLabel("vol"), weightedLabel("cap")], ["Vol weighted", "Cap weighted"]);
  assert.equal(
    marketAnswer(COINS, "vol"),
    "100 largest coins by market cap, sized by 24 hour volume and coloured by 24 hour change: 12 of 100 rose, volume weighted change -7.93%, largest move STRK +33.01%.",
  );
  assert.equal(
    marketAnswer(COINS, "cap"),
    "100 largest coins by market cap, sized by market cap and coloured by 24 hour change: 12 of 100 rose, market cap weighted change -9.37%, largest move STRK +33.01%.",
  );
  // the How lists: a symbol several coins share is named once, with its count
  assert.deepEqual(uniqueSymbols(["WETH", "STETH", "WETH"]), ["WETH (2)", "STETH"]);
});

test("subnet heatmap: 132 tiles by market cap, each window's own clamp, names on big tiles, the selected tile outlined", () => {
  for (const [win, key] of [
    ["1h", "h1"],
    ["1d", "d1"],
    ["1w", "w1"],
  ]) {
    const tiles = subnetTiles(SUBNETS, win);
    assert.equal(tiles.length, 132);
    assert.deepEqual(tiles.slice(0, 5).map((t) => t.label), ["SN51", "SN64", "SN4", "SN8", "SN53"]);
    const m = layoutHeatmap(tiles, 1000, { steps: SUBNET_STEPS[win], caption: `${win.toUpperCase()} change`, selected: "sn64" });
    assert.equal(m.hits.length, 132);
    assert.deepEqual(m.keys.slice(0, 3), ["sn51", "sn64", "sn4"]);
    const fills = m.nodes.filter((n) => n.t === "g").map((g) => g.kids[0].c);
    const nulls = SUBNETS.filter((s) => typeof s[key] !== "number").length;
    assert.equal(fills.filter((c) => c === "hm-t hm-na").length, nulls, win);
    // "n/a" joins the legend only when a tile has no reading (1W: 3 subnets younger than the week)
    assert.equal(m.nodes.some((n) => n.t === "text" && n.s === "n/a" && n.c === "t-tick"), nulls > 0);
    const sel = m.nodes.find((n) => n.t === "rect" && n.c === "hm-sel");
    const at = m.hits.find((h) => h.key === "sn64");
    assert.ok(sel && Math.abs(sel.x - (at.x + 1)) < 0.11 && Math.abs(sel.w - (at.w - 2)) < 0.11);
  }
  const m = layoutHeatmap(subnetTiles(SUBNETS, "1d"), 1000, { steps: SUBNET_STEPS["1d"], caption: "1D change" });
  const sn51 = m.nodes.find((n) => n.t === "g" && n.k === "sn51");
  assert.deepEqual(sn51.kids.slice(1).map((t) => t.s), ["SN51", "lium.io", "-1.8%"]);
  assert.ok(m.logos.some((l) => l.key === "sn51"));
  assert.equal(m.logos.length, 75);
});

test("subnet heatmap: tooltips, table and tiles agree; a missing source reads n/a, a new subnet 'new'", () => {
  const tiles = subnetTiles(SUBNETS, "1d");
  const sn51 = tiles[0];
  assert.equal(sn51.tip.value, "SN51");
  assert.equal(sn51.tip.name, "lium.io");
  assert.deepEqual(sn51.tip.rows.slice(0, 4), [
    { a: "1H", b: "+0.02%" },
    { a: "1D", b: "-1.79%" },
    { a: "1W", b: "-8.05%" },
    { a: "Market cap", b: "716K τ" },
  ]);
  assert.deepEqual(sn51.tip.rows[4], { a: "Price", b: "n/a" });
  const rows = subnetTable(SUBNETS, "1d");
  assert.equal(rows.length, 132);
  assert.deepEqual(rows[0], ["SN51", "lium.io", "716,396", "-1.79%"]);
  // the 1H and 1D source too old: every tile n/a, the table too
  const gone = subnetTiles(SUBNETS, "1d", ["1h", "1d"]);
  assert.ok(gone.every((t) => t.change === null));
  assert.ok(subnetTable(SUBNETS, "1d", ["1h", "1d"]).every((r) => r[3] === "n/a"));
  const st = subnetStats(SUBNETS, "1d");
  assert.equal(st.up, 50);
  assert.equal(st.known, 132);
  assert.ok(Math.abs(st.capShare - 0.2503422) < 1e-6);
  assert.ok(Math.abs(st.weighted - -0.0140688) < 1e-6, "the 1D change weighted by market cap");
  // the top mover only among subnets of 10K TAO or more: SN131 moved +115.98% on a 317 τ cap, so SN28 (-14.18%) leads
  assert.equal(TOP_MOVER_MIN_TAO, 10_000);
  assert.equal(SUBNETS.filter((x) => x.marketCapTao >= TOP_MOVER_MIN_TAO).length, 88);
  assert.deepEqual(st.top, { label: "SN28", change: -0.14177142570985035 });
  assert.deepEqual(subnetStats(SUBNETS, "1w").top, { label: "SN74", change: 0.5061435423779079 });
  assert.equal(subnetStats(SUBNETS, "1h").top.label, "SN31");
  // "up" is what the table shows as up at 2 decimals: of the 53 subnets whose hour was above zero, 15 read 0.00%
  assert.equal(SUBNETS.filter((x) => x.h1 > 0).length, 53);
  assert.equal(subnetStats(SUBNETS, "1h").up, 38);
  assert.deepEqual(
    [0.00004, 0.00005, -0.00004, 0.0001].map((change, i) => heatSummary([{ key: String(i), size: 1, change }]).up),
    [0, 1, 0, 1],
  );
  assert.equal(
    subnetAnswer(SUBNETS, "1d"),
    "132 subnets sized by market cap in TAO and coloured by their 1D change: 50 of 132 rose, market cap weighted change -1.41%, largest move of a subnet with 10.0K TAO or more SN28 -14.18%.",
  );
  // no reading for the window: no weighted change, no top mover
  const off = subnetStats(SUBNETS, "1d", ["1d"]);
  assert.deepEqual([off.known, off.weighted, off.top], [0, null, null]);
  // a subnet registered after the anchor
  const fresh = subnetTiles([{ ...SUBNETS[0], w1: "new" }], "1w");
  assert.equal(fresh[0].text, "new");
  assert.equal(fresh[0].change, null);
  assert.deepEqual(heatSummary([]), { up: 0, known: 0, upSizeShare: null, weighted: null, top: null });
});

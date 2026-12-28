// The heatmaps' layout (lib/hub/charts/heatmap.ts) on real data: Hyperliquid's 179 listed perps of Dec 4, 2026, 05:28
// UTC (the metaAndAssetCtxs fixture through parseMarks and marketCoins) and the 132 subnets of block 9,645,845 (the
// screener's rows). The scale's steps, the tiles, their labels (and the subnets' logos), the legend, the hits in rank
// order, the phones' "Other N" tile (laid out last, in the bottom right corner, filled by its tiles' weighted change),
// the stat tiles and the table rows.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";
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
  shownChange,
  heatLegend,
  edgeWords,
  keepCount,
  labelWidth,
  layoutHeatmap,
  marketAnswer,
  marketOtherWords,
  marketStats,
  marketTable,
  marketTiles,
  subnetAnswer,
  subnetOtherWords,
  subnetStats,
  subnetTable,
  subnetTiles,
  tileLines,
  weightedLabel,
} from "../lib/hub/charts/heatmap.ts";
import { signedPct } from "../lib/hub/format.ts";
import { MARKET_DEFINITIONS, bittensorDefinitions } from "../lib/hub/definitions.ts";

const fx = (name) => new URL(`./fixtures/hub/${name}`, import.meta.url);
const COINS = marketCoins(parseMarks(JSON.parse(gunzipSync(readFileSync(fx("hl-meta-ctxs-2026-12-04.json.gz"))).toString("utf8"))).coins);
const SUBNETS = JSON.parse(readFileSync(fx("bt-heatmap-items-2026-12-04.json"), "utf8")).items.map((s) => ({ ...s, priceTao: null }));
const OPTS = { steps: MARKET_STEPS, caption: "24H change", logos: false };

/** Every node, groups opened. */
const flat = (nodes) => nodes.flatMap((n) => (n.t === "g" ? [n, ...flat(n.kids)] : [n]));
const texts = (model) => flat(model.nodes).filter((n) => n.t === "text");

test("the scale: direction first, grey only for a change that reads 0.0%, then a shade by the window's two edges", () => {
  assert.deepEqual(MARKET_STEPS, [0.03, 0.08]);
  assert.deepEqual(SUBNET_STEPS, { "1h": [0.004, 0.01], "1d": [0.03, 0.08], "1w": [0.08, 0.2] });
  // the legend's labels: the edges at the joins of the shades they separate, "0%" under the grey swatch's middle (it
  // read "0.0%" until Dec 14, 2026: the tile still reads 0.0% when it is grey)
  assert.deepEqual(heatLegend(MARKET_STEPS), [
    { s: "-8%", at: 1 },
    { s: "-3%", at: 2 },
    { s: "0%", at: 3.5 },
    { s: "+3%", at: 5 },
    { s: "+8%", at: 6 },
  ]);
  assert.deepEqual(heatLegend(SUBNET_STEPS["1h"]).map((l) => l.s), ["-1%", "-0.4%", "0%", "+0.4%", "+1%"]);
  assert.deepEqual(heatLegend(SUBNET_STEPS["1d"]).map((l) => l.s), ["-8%", "-3%", "0%", "+3%", "+8%"]);
  assert.deepEqual(heatLegend(SUBNET_STEPS["1w"]).map((l) => l.s), ["-20%", "-8%", "0%", "+8%", "+20%"]);
  assert.deepEqual([edgeWords(MARKET_STEPS), edgeWords(SUBNET_STEPS["1h"]), edgeWords(SUBNET_STEPS["1w"])], ["3% and 8%", "0.4% and 1%", "8% and 20%"]);
  const cases = [
    // grey: only what reads 0.0% at one decimal
    [0, 3],
    [0.0004, 3],
    [-0.0004, 3],
    // any other change takes its own side, however small: +0.06% reads +0.1% and is teal (the old scale gave it grey,
    // as it did everything under 1.5%)
    [0.0006, 4],
    [-0.0006, 2],
    [0.0149, 4],
    [-0.0149, 2],
    // the smallest shade up to 2.9% as shown; 2.96% reads 3.0%, the edge, and takes the shade that starts there
    [0.0294, 4],
    [0.0296, 5],
    [0.03, 5],
    [-0.0296, 1],
    [0.0794, 5],
    [0.0796, 6],
    [0.08, 6],
    [-0.08, 0],
    [3.5, 6],
    [-0.99, 0],
  ];
  for (const [x, step] of cases) assert.equal(heatStep(x, MARKET_STEPS), step, String(x));
  // each window its own edges; the tile's one decimal decides (0.39% reads 0.4%, the 1H middle shade's edge)
  assert.equal(heatStep(0.115, SUBNET_STEPS["1d"]), 6);
  assert.equal(heatStep(0.3, SUBNET_STEPS["1w"]), 6);
  assert.equal(heatStep(0.19, SUBNET_STEPS["1w"]), 5);
  assert.equal(heatStep(0.007, SUBNET_STEPS["1h"]), 5);
  assert.equal(heatStep(0.0039, SUBNET_STEPS["1h"]), 5);
  assert.equal(heatStep(0.0034, SUBNET_STEPS["1h"]), 4);
  assert.equal(heatStep(-0.0004, SUBNET_STEPS["1h"]), 3);
  // a tile's fill is the step of the change its label shows (one decimal): HYPE's +1.455% reads "+1.5%" and is teal
  assert.deepEqual([shownChange(0.0145512), shownChange(-0.0145512), shownChange(null)], [0.015, -0.015, null]);
  assert.ok(Math.abs(shownChange(0.10449) - 0.104) < 1e-15);
  assert.equal(heatStep(shownChange(0.0296), MARKET_STEPS), heatStep(0.0296, MARKET_STEPS), "rounding twice changes nothing");
  const hypeAt = layoutHeatmap(marketTiles(COINS, "vol"), 1000, OPTS).nodes.find((n) => n.t === "g" && n.k === "HYPE");
  assert.deepEqual(hypeAt.kids.slice(1).map((t) => t.s), ["HYPE", "+1.5%"]);
  assert.equal(hypeAt.kids[0].c, "hm-t hm-s4");
  // every labelled tile: grey exactly when its label reads 0.0%, else its sign's side
  for (const by of ["vol", "oi"]) {
    for (const g of layoutHeatmap(marketTiles(COINS, by), 1000, OPTS).nodes.filter((n) => n.t === "g" && n.kids.length > 2)) {
      const step = Number(/hm-s(\d)/.exec(g.kids[0].c)[1]);
      const label = g.kids.at(-1).s;
      const shown = Number(label.replace("%", "")) / 100;
      if (/\.\d%$/.test(label)) assert.equal(heatStep(shown, MARKET_STEPS), step, `${g.k} ${label}`);
      assert.equal(step === 3, label === "0.0%" || label === "0%", `${g.k} ${label}`);
      if (step !== 3) assert.equal(step > 3, label.startsWith("+"), `${g.k} ${label}`);
    }
  }
  for (const x of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(heatStep(x, MARKET_STEPS), null);
  // BTC's -10.12% on Dec 4 takes the largest fall's colour (8% or more), ETH's -2.54% the smallest, ZEC's +20.68% the
  // largest rise's (each from its mid, the price the live poll carries on)
  assert.deepEqual(COINS.slice(0, 3).map((c) => [c.coin, signedPct(c.ch24h, 2), heatStep(c.ch24h, MARKET_STEPS)]), [
    ["BTC", "-10.12%", 0],
    ["ETH", "-2.54%", 2],
    ["ZEC", "+20.68%", 6],
  ]);
});

test("the scale on real data: grey only where the tile reads 0.0%, every other tile on its own side", () => {
  // Dec 4, 2026: the 132 subnets of block 9,645,845 and the 179 perps of 05:28 UTC, tiles per class (hm-s0 to hm-s6,
  // then n/a). The old nearest-step scale made 75 of the 132 subnets grey over 1D (every move under 1.5%).
  const classes = (tiles, steps) => {
    const m = layoutHeatmap(tiles, 1000, { steps, caption: "x" });
    const out = [0, 0, 0, 0, 0, 0, 0, 0];
    for (const g of m.nodes.filter((n) => n.t === "g")) {
      const k = /hm-(s(\d)|na)/.exec(g.kids[0].c);
      out[k[2] === undefined ? 7 : Number(k[2])]++;
    }
    return out;
  };
  assert.deepEqual(classes(subnetTiles(SUBNETS, "1h"), SUBNET_STEPS["1h"]), [3, 6, 10, 95, 7, 4, 7, 0]);
  assert.deepEqual(classes(subnetTiles(SUBNETS, "1d"), SUBNET_STEPS["1d"]), [7, 16, 57, 5, 35, 7, 5, 0]);
  assert.deepEqual(classes(subnetTiles(SUBNETS, "1w"), SUBNET_STEPS["1w"]), [9, 32, 61, 1, 12, 7, 7, 3]);
  assert.deepEqual(classes(marketTiles(COINS, "vol"), MARKET_STEPS), [16, 82, 50, 1, 14, 10, 6, 0]);
  // grey is exactly the tiles whose change reads 0.0% (1H: 95 subnets moved less than 0.05% in the hour)
  for (const [win, key] of [
    ["1h", "h1"],
    ["1d", "d1"],
    ["1w", "w1"],
  ]) {
    const flat = SUBNETS.filter((s) => typeof s[key] === "number" && signedPct(s[key], 1) === "0.0%").length;
    assert.equal(classes(subnetTiles(SUBNETS, win), SUBNET_STEPS[win])[3], flat, win);
  }
  // the old scale on the same 1D read, for the record: the nearest of -15, -8, -3, 0, +3, +8, +15 % (halfway the larger)
  const nearest = (x) => {
    const a = Math.abs(shownChange(x));
    const k = a < 0.015 - 1e-12 ? 0 : a < 0.055 - 1e-12 ? 1 : a < 0.115 - 1e-12 ? 2 : 3;
    return x < 0 ? 3 - k : 3 + k;
  };
  assert.equal(SUBNETS.filter((s) => nearest(s.d1) === 3).length, 75);
});

test("label tiers with logos (subnets): a logo, line and change; then a small logo; then the line; then the logo alone", () => {
  const t = { label: "BTC", change: -0.1189 };
  assert.deepEqual(tileLines(t, 568, 384), { f: 28, fc: 15, fn: 15, logo: 34, name: "", label: "BTC", change: "-11.9%", pad: 6 });
  const sn = tileLines({ label: "SN51", name: "lium.io", change: 0.012 }, 240, 160);
  assert.ok(sn.logo > 0 && sn.name === "lium.io" && sn.change === "+1.2%", JSON.stringify(sn));
  // a mid tile: a small logo over its line and change
  assert.deepEqual(tileLines(t, 56, 60), { f: 13, fc: 11, fn: 11, logo: 18, name: "", label: "BTC", change: "-11.9%", pad: 6 });
  // a smaller tile: the line and the change at no decimals when one decimal does not fit
  assert.deepEqual(tileLines(t, 40, 40), { f: 11, fc: 11, fn: 11, logo: 0, name: "", label: "BTC", change: "-12%", pad: 5 });
  // never "0%" for a change that reads +0.3% (its tile is teal): the line without it; "0%" only for one that reads 0.0%
  assert.deepEqual(tileLines({ label: "BTC", change: 0.003 }, 40, 40).change, "+0.3%");
  assert.deepEqual(tileLines({ label: "BTC", change: 0.003 }, 32, 40), { f: 11, fc: 0, fn: 0, logo: 16, name: "", label: "BTC", change: "", pad: 4 });
  assert.equal(tileLines({ label: "BTC", change: 0.0003 }, 32, 40).change, "0%");
  assert.equal(tileLines({ label: "BTC", change: -0.006 }, 32, 40).change, "-1%");
  // with the scale's edges, the whole number never names another shade than the fill's: +2.6% is the shade under 3%,
  // so not "+3%" (the legend puts +3% where the next shade starts); TAO's -7.73% of Dec 4 not "-8%"; -8.4% keeps "-8%"
  // and +2.96% (reads +3.0%, the next shade) keeps "+3%". Without the edges only the side is checked.
  assert.equal(tileLines({ label: "BTC", change: 0.026 }, 40, 40).change, "+3%");
  // (the one decimal at 10 px where it fits, else the line alone)
  assert.deepEqual(tileLines({ label: "BTC", change: 0.026 }, 40, 40, true, MARKET_STEPS), { f: 10, fc: 10, fn: 10, logo: 0, name: "", label: "BTC", change: "+2.6%", pad: 5 });
  assert.equal(tileLines({ label: "TAO", change: -0.0773 }, 36, 33, false, MARKET_STEPS).change, "-7.7%"); // fits since Dec 28, 2026 (a shorter minus)
  assert.equal(tileLines({ label: "TAO", change: -0.084 }, 36, 33, false, MARKET_STEPS).change, "-8%");
  assert.equal(tileLines({ label: "BTC", change: 0.0296 }, 36, 33, false, MARKET_STEPS).change, "+3%");
  // production's 1H SN50 (+0.69%, the shade under 1%) and 1W SN41 (-19.9%, the shade under 20%)
  assert.deepEqual([tileLines({ label: "SN50", change: 0.0069 }, 36, 33, false).change, tileLines({ label: "SN50", change: 0.0069 }, 36, 33, false, SUBNET_STEPS["1h"]).change], ["+1%", ""]);
  assert.deepEqual([tileLines({ label: "SN41", change: -0.199 }, 36, 33, false).change, tileLines({ label: "SN41", change: -0.199 }, 36, 33, false, SUBNET_STEPS["1w"]).change], ["-20%", ""]);
  assert.equal(tileLines({ label: "BTC", change: 0.0003 }, 32, 40, true, MARKET_STEPS).change, "0%");
  // a thin or small tile: the line alone
  assert.deepEqual(tileLines(t, 300, 24), { f: 11, fc: 0, fn: 0, logo: 0, name: "", label: "BTC", change: "", pad: 3 });
  assert.deepEqual(tileLines(t, 30, 30), { f: 11, fc: 0, fn: 0, logo: 0, name: "", label: "BTC", change: "", pad: 3 });
  // no room for the line: the logo alone (12 to 24 px); a tile too small even for that shows nothing
  assert.deepEqual(tileLines(t, 20, 20), { f: 0, fc: 0, fn: 0, logo: 16, name: "", label: "", change: "", pad: 2 });
  assert.equal(tileLines(t, 14, 14), null);
  // a long label never overflows: the tile gets a smaller size, its logo alone, or nothing
  const long = tileLines({ label: "PIEVERSE", change: -0.05 }, 60, 50);
  assert.ok(!long || !long.label || labelWidth("PIEVERSE", long.f) <= 60 - 2 * long.pad, JSON.stringify(long));
  // CJK labels count as wide glyphs
  assert.equal(labelWidth("币安人生", 10), 40);
  assert.equal(labelWidth("BTC", 10), 21);
  assert.equal(labelWidth("-11.9%", 10), 34);
});

test("label tiers without logos (perps): line and change, then the line alone, then the line shortened; 32 px is never blank", () => {
  const t = { label: "BTC", change: -0.1012 };
  // no logo slot anywhere: the text takes the room
  assert.deepEqual(tileLines(t, 568, 384, false), { f: 28, fc: 15, fn: 15, logo: 0, name: "", label: "BTC", change: "-10.1%", pad: 6 });
  assert.deepEqual(tileLines(t, 56, 60, false), { f: 13, fc: 11, fn: 11, logo: 0, name: "", label: "BTC", change: "-10.1%", pad: 6 });
  assert.deepEqual(tileLines(t, 40, 33, false), { f: 11, fc: 11, fn: 11, logo: 0, name: "", label: "BTC", change: "-10%", pad: 4 });
  // the name alone at small sizes (3 px padding), never a logo
  assert.deepEqual(tileLines(t, 32, 32, false), { f: 11, fc: 0, fn: 0, logo: 0, name: "", label: "BTC", change: "", pad: 3 });
  assert.deepEqual(tileLines({ label: "STRK", change: 0.3 }, 35.9, 46.8, false), { f: 10, fc: 0, fn: 0, logo: 0, name: "", label: "STRK", change: "", pad: 3 });
  // a long name in a small tile: shortened, at least two characters kept, the tooltip and table give it whole
  assert.deepEqual(tileLines({ label: "FARTCOIN", change: -0.05 }, 32, 32, false), { f: 11, fc: 0, fn: 0, logo: 0, name: "", label: "FA…", change: "", pad: 3 });
  assert.equal(tileLines({ label: "FARTCOIN", change: -0.05 }, 60, 50, false).label, "FARTCO…");
  // every tile 32 px or more on its short side shows its name, whatever the name's widest glyphs
  for (const label of ["W", "WW", "MMMM", "WWWWWWWWWWWW", "kPEPE", "FARTCOIN", "0G"]) {
    for (const [w, h] of [[32, 32], [32, 300], [300, 32], [33, 40]]) {
      const l = tileLines({ label, change: 0.01 }, w, h, false);
      assert.ok(l && l.label && l.label.replace("…", "").length >= Math.min(2, label.length), `${label} ${w}x${h}: ${JSON.stringify(l)}`);
      assert.ok(labelWidth(l.label, l.f) <= w - 2 * l.pad && l.f <= h - 2 * l.pad, `${label} ${w}x${h} inside`);
    }
  }
  // below that a tile may stay empty; one letter and an ellipsis is never drawn
  assert.equal(tileLines({ label: "TRUMP", change: 0.06 }, 20.4, 27.3, false), null);
});

test("every change a tile shows names the shade it is filled with, at one decimal or none, in every window and at every width", () => {
  const sets = [
    ...["1h", "1d", "1w"].map((win) => [win, subnetTiles(SUBNETS, win), SUBNET_STEPS[win], subnetOtherWords(win), true]),
    ["vol", marketTiles(COINS, "vol"), MARKET_STEPS, marketOtherWords("vol"), false],
    ["oi", marketTiles(COINS, "oi"), MARKET_STEPS, marketOtherWords("oi"), false],
  ];
  let whole = 0;
  for (const width of [240, 254, 288, 324, 358, 599, 600, 700, 760, 1000, 1038]) {
    for (const [name, tiles, steps, otherWords, logos] of sets) {
      const m = layoutHeatmap(tiles, width, { steps, caption: "x", merge: width < 600, otherWords, logos });
      for (const g of m.nodes.filter((n) => n.t === "g")) {
        const step = /hm-s(\d)/.exec(g.kids[0].c);
        const label = g.kids.find((k) => k.t === "text" && /^[+-]?[\d,.]+%$/.test(k.s))?.s;
        if (!step || !label) continue;
        if (!/\.\d%$/.test(label)) whole++;
        assert.equal(heatStep(Number(label.replace(/[%,]/g, "")) / 100, steps), Number(step[1]), `${width} ${name} ${g.k} ${label} on hm-s${step[1]}`);
      }
    }
  }
  assert.ok(whole > 50, `whole number labels are checked too (${whole})`);
});

test("the footer's heatmap definitions name no edge the scales do not have", () => {
  // the crypto heatmap's line once said "from -13% to +13%", a clamp the scale no longer has
  const pcts = (s) => (s.match(/[+-]?\d+(?:\.\d+)?%/g) ?? []).map((p) => p.replace(/^[+-]/, ""));
  // the legend's labels, and "0.0%": the reading a grey tile shows (the legend writes it "0%" since Dec 14, 2026)
  const labels = (sets) => [...sets.flatMap((s) => heatLegend(s).map((l) => l.s.replace(/^[+-]/, ""))), "0.0%"];
  const tile = MARKET_DEFINITIONS.find((d) => d.term === "Heatmap tile").text;
  assert.match(tile, /grey at 0\.0%, coral down, teal up/);
  for (const p of pcts(tile)) assert.ok(labels([MARKET_STEPS]).includes(p), `Heatmap tile: ${p}`);
  const sub = bittensorDefinitions().find((d) => d.term === "Subnet heatmap").text;
  for (const p of pcts(sub)) assert.ok(labels(Object.values(SUBNET_STEPS)).includes(p), `Subnet heatmap: ${p}`);
});

test("crypto heatmap, desktop: 179 tiles by 24h volume, hits in rank order, every tile and label inside, no logos, the legend under them", () => {
  for (const by of ["vol", "oi"]) {
    for (const width of [1000, 760]) {
      const m = layoutHeatmap(marketTiles(COINS, by), width, { ...OPTS, merge: false, otherWords: marketOtherWords(by) });
      assert.equal(m.w, width);
      assert.equal(m.h, 420);
      assert.deepEqual(heatHeights(width), { tiles: 384, legend: 36 });
      assert.equal(m.hitMode, "box");
      assert.equal(m.hits.length, 179);
      assert.equal(m.other, null);
      assert.deepEqual(m.keys, COINS.map((c) => c.coin), "keyboard order is rank order");
      assert.deepEqual(m.hits.map((h) => h.key), m.keys);
      // the hits tile the plot exactly
      const area = m.hits.reduce((s, h) => s + h.w * h.h, 0);
      assert.ok(Math.abs(area - width * 384) < width * 384 * 0.002, String(area));
      for (const h of m.hits) assert.ok(h.x >= -0.05 && h.y >= -0.05 && h.x + h.w <= width + 0.05 && h.y + h.h <= 384.05, JSON.stringify(h));
      // every tile is one group keyed by its perp; fills are classes only; no logo anywhere (names only)
      const groups = m.nodes.filter((n) => n.t === "g");
      assert.equal(groups.length, 179);
      for (const g of groups) assert.match(g.kids[0].c, /^hm-t hm-(s[0-6]|na)$/);
      assert.equal(m.logos.length, 0);
      // labels sit inside their tile's padding (by the generous width estimate) and are clipped to it
      const byKey = new Map(marketTiles(COINS, by).map((t) => [t.key, t]));
      for (const g of groups.filter((x) => x.kids.length > 1)) {
        const hit = m.hits.find((h) => h.key === g.k);
        const { pad } = tileLines(byKey.get(g.k), hit.w, hit.h, false);
        assert.ok(g.clip && m.clips.some((c) => c.id === g.clip));
        for (const t of g.kids.slice(1)) {
          const size = Number(/hm-f(\d+)/.exec(t.c)[1]);
          assert.ok(labelWidth(t.s, size) <= hit.w - 2 * pad + 0.5, `${t.s} in ${hit.w}`);
          assert.ok(t.y > hit.y && t.y < hit.y + hit.h, `${t.s} y`);
        }
      }
      // no tile 32 px or more on its short side is blank
      for (const h of m.hits.filter((x) => Math.min(x.w, x.h) >= 32)) {
        const g = groups.find((x) => x.k === h.key);
        assert.ok(g.kids.length > 1 && g.kids[1].s.replace("…", "").length >= 2, `${by} ${width}: ${h.key} ${h.w}x${h.h} is blank`);
      }
      // BTC is the largest tile: its name and change
      const btc = groups.find((g) => g.k === "BTC");
      assert.deepEqual(btc.kids.slice(1).map((t) => [t.s, t.c]), [
        ["BTC", "hm-l hm-f28"],
        ["-10.1%", "hm-c hm-f15"],
      ]);
      // the legend: caption and 7 swatches, the edges under their joins and 0% under the grey, under the tiles
      const legend = m.nodes.filter((n) => n.t === "rect" && /^hm-k /.test(n.c));
      assert.equal(legend.length, 7);
      for (const r of legend) assert.ok(r.y >= 384 && r.y + r.h <= m.h);
      assert.deepEqual(m.nodes.filter((n) => n.t === "text" && n.c === "t-tick").map((t) => t.s), ["-8%", "-3%", "0%", "+3%", "+8%"]);
      assert.ok(m.nodes.some((n) => n.t === "text" && n.c === "t-cap" && n.s === "24H change"));
    }
  }
  // what the desktop shows on Dec 4: 10 tiles labelled by volume (BTC alone is 69% of it), 31 by open interest
  const m = layoutHeatmap(marketTiles(COINS, "vol"), 1000, OPTS);
  assert.equal(texts(m).filter((t) => /hm-l/.test(t.c)).length, 10);
  const oi = layoutHeatmap(marketTiles(COINS, "oi"), 1000, OPTS);
  assert.equal(texts(oi).filter((t) => /hm-l/.test(t.c)).length, 31);
  // the same tiles by open interest: rank order still, different areas
  assert.deepEqual(oi.keys, m.keys);
  assert.notDeepEqual(oi.hits[1], m.hits[1]);
});

test("the legend: 7 swatches, each edge under the join of the shades it separates, 0% under the grey, No data set apart; it fits at every width", () => {
  const sets = [MARKET_STEPS, SUBNET_STEPS["1h"], SUBNET_STEPS["1d"], SUBNET_STEPS["1w"]];
  const withNa = [{ ...subnetTiles(SUBNETS, "1d")[0], key: "x", change: null, text: "new" }];
  for (const steps of sets) {
    for (const width of [240, 256, 288, 324, 358, 599, 600, 760, 1000]) {
      for (const na of [false, true]) {
        const tiles = [...subnetTiles(SUBNETS, "1d").slice(0, 20), ...(na ? withNa : [])];
        const m = layoutHeatmap(tiles, width, { steps, caption: "1W change" });
        const tag = `${steps} ${width} ${na}`;
        const sw = m.nodes.filter((n) => n.t === "rect" && /^hm-k /.test(n.c));
        assert.deepEqual(sw.map((r) => r.c.slice(5)), [...[0, 1, 2, 3, 4, 5, 6].map((i) => `hm-s${i}`), ...(na ? ["hm-na"] : [])], tag);
        const ticks = m.nodes.filter((n) => n.t === "text" && n.c === "t-tick");
        assert.deepEqual(ticks.map((t) => t.s), [...heatLegend(steps).map((l) => l.s), ...(na ? ["No data"] : [])], tag);
        // swatches and labels inside the svg, the labels (11 px) clear of each other by 1 px or more, 2 from the narrowest phone up
        for (const r of sw) assert.ok(r.x >= 0 && r.x + r.w <= m.w + 0.01 && r.y + r.h <= m.h, `${tag} swatch ${JSON.stringify(r)}`);
        const box = ticks.map((t) => ({ s: t.s, l: t.x - labelWidth(t.s, 11) / (t.a === "end" ? 1 : 2), r: t.x + (t.a === "end" ? 0 : labelWidth(t.s, 11) / 2) }));
        for (const b of box) assert.ok(b.l >= 0 && b.r <= m.w, `${tag} ${b.s} [${b.l}, ${b.r}]`);
        for (let i = 1; i < box.length; i++) assert.ok(box[i].l - box[i - 1].r >= (width < 288 ? 1 : 2), `${tag} ${box[i - 1].s} / ${box[i].s}`);
        for (const t of ticks) assert.ok(t.y <= m.h, tag);
        // an edge sits in the gap between the two swatches it separates; 0% over the grey swatch's middle
        const mid = (r) => r.x + r.w / 2;
        const [e1, e2, zero, e3, e4] = ticks;
        for (const [t, i] of [
          [e1, 1],
          [e2, 2],
          [e3, 5],
          [e4, 6],
        ]) {
          assert.ok(t.x >= sw[i - 1].x + sw[i - 1].w - 0.05 && t.x <= sw[i].x + 0.05, `${tag} ${t.s} at ${t.x}`);
        }
        assert.equal(zero.s, "0%", tag);
        assert.ok(Math.abs(zero.x - mid(sw[3])) < 0.06, `${tag} 0% at ${zero.x}`);
        if (na) {
          // No data: its own swatch, further from the scale than the scale's swatches are from each other, its label under it, ending where it ends
          assert.ok(sw[7].x - (sw[6].x + sw[6].w) > sw[1].x - (sw[0].x + sw[0].w) + 4, tag);
          assert.ok(ticks[5].a === "end" && Math.abs(ticks[5].x - (sw[7].x + sw[7].w)) < 0.06, tag);
        }
      }
    }
  }
});

test("phones: tiles too small to see merge into Other N, laid out last in the bottom right, filled by their weighted change", () => {
  for (const width of [288, 324, 358]) {
    for (const by of ["vol", "oi"]) {
      const tiles = marketTiles(COINS, by);
      const m = layoutHeatmap(tiles, width, { ...OPTS, merge: true, otherWords: marketOtherWords(by) });
      assert.equal(m.h, 520);
      const th = heatHeights(width).tiles;
      assert.ok(m.other && m.other.count > 0);
      assert.equal(m.hits.length + m.other.count - 1, 179);
      assert.equal(m.other.index, m.hits.length - 1);
      assert.equal(m.keys.at(-1), OTHER_KEY, "last in keyboard order");
      // every kept tile at least PHONE_SIDE on its short side, Other at least OTHER_SIDE, in the bottom right corner
      for (const h of m.hits.slice(0, -1)) assert.ok(h.w >= PHONE_SIDE && h.h >= PHONE_SIDE, JSON.stringify(h));
      const o = m.hits.at(-1);
      assert.ok(o.w >= OTHER_SIDE && o.h >= OTHER_SIDE, JSON.stringify(o));
      assert.ok(Math.abs(o.x + o.w - width) < 0.11 && Math.abs(o.y + o.h - th) < 0.11, `${width} ${by}: ${JSON.stringify(o)}`);
      // the kept tiles are the largest, in rank order
      const kept = m.keys.slice(0, -1);
      const size = (c) => (by === "vol" ? c.vol : c.oi);
      const largest = [...COINS].sort((a, b) => size(b) - size(a)).slice(0, kept.length).map((c) => c.coin);
      assert.deepEqual([...kept].sort(), [...largest].sort());
      assert.deepEqual(kept, COINS.filter((c) => kept.includes(c.coin)).map((c) => c.coin));
      // Other: the merged perps' size weighted change, as its fill and in its tooltip, inside a thin inner edge
      const merged = COINS.filter((c) => !kept.includes(c.coin));
      const weighted = merged.reduce((s, c) => s + size(c) * c.ch24h, 0) / merged.reduce((s, c) => s + size(c), 0);
      assert.ok(Math.abs(m.other.change - weighted) < 1e-12);
      const g = m.nodes.find((n) => n.t === "g" && n.k === OTHER_KEY);
      assert.equal(g.kids[0].c, `hm-t hm-s${heatStep(shownChange(weighted), MARKET_STEPS)} hm-o`);
      assert.equal(g.kids[1].c, "hm-ob");
      assert.ok(g.kids.slice(2).some((t) => /^Other/.test(t.s)), "labelled Other");
      assert.deepEqual(o.tip.value, `Other ${m.other.count}`);
      assert.deepEqual(o.tip.rows[1], { a: `24H, ${weightedLabel(by).replace("Vol", "vol")}`, b: signedPct(weighted, 2) });
      assert.equal(m.logos.length, 0, "no logos on the perps' map");
      // no kept tile 32 px or more on its short side is blank on a phone either
      for (const h of m.hits.filter((x) => Math.min(x.w, x.h) >= 32)) {
        const t = m.nodes.find((n) => n.t === "g" && n.k === h.key);
        assert.ok(t.kids.length > 1, `${width} ${by}: ${h.key} blank`);
      }
    }
  }
  // Dec 4 at 324 px: by volume 12 perps of their own and Other 167 at -2.54%; by open interest 40 and Other 139
  const m = layoutHeatmap(marketTiles(COINS, "vol"), 324, { ...OPTS, merge: true, otherWords: marketOtherWords("vol") });
  assert.deepEqual([m.hits.length - 1, m.other.count, signedPct(m.other.change, 2)], [12, 167, "-2.54%"]);
  assert.deepEqual(m.hits.at(-1).tip, {
    value: "Other 167",
    name: "The smallest perps, in the table",
    rows: [
      { a: "Volume 24H", b: "$479M" },
      { a: "24H, vol weighted", b: "-2.54%" },
    ],
  });
  const oi = layoutHeatmap(marketTiles(COINS, "oi"), 324, { ...OPTS, merge: true, otherWords: marketOtherWords("oi") });
  assert.deepEqual([oi.hits.length - 1, oi.other.count, signedPct(oi.other.change, 2)], [40, 139, "-2.70%"]);
  assert.deepEqual(oi.hits.at(-1).tip.rows, [
    { a: "Open interest", b: "$188M" },
    { a: "24H, OI weighted", b: "-2.70%" },
  ]);
  // subnets at 324 px: 103 of their own and Other 29
  const sn = layoutHeatmap(subnetTiles(SUBNETS, "1d"), 324, { steps: SUBNET_STEPS["1d"], caption: "1D change", merge: true, otherWords: subnetOtherWords("1d") });
  assert.deepEqual([sn.hits.length - 1, sn.other.count], [103, 29]);
  for (const h of sn.hits.slice(0, -1)) assert.ok(h.w >= PHONE_SIDE && h.h >= PHONE_SIDE);
  assert.ok(sn.hits.at(-1).w >= OTHER_SIDE && sn.hits.at(-1).h >= OTHER_SIDE);
  assert.deepEqual(sn.hits.at(-1).tip.rows, [
    { a: "Market cap", b: "59.3K τ" },
    { a: "1D, cap weighted", b: "-2.17%" },
  ]);
  // without merge (a phone that asks for every tile) all 179 are drawn
  assert.equal(layoutHeatmap(marketTiles(COINS, "vol"), 324, OPTS).hits.length, 179);
  // keepCount: all tiles when they can all be seen; the merged tile needs room of its own
  assert.equal(keepCount([1, 1, 1, 1], { x: 0, y: 0, w: 200, h: 200 }), 4);
  assert.equal(keepCount([1000, 1, 1, 1], { x: 0, y: 0, w: 200, h: 200 }), 1);
});

test("crypto heatmap: tooltips, table rows and tiles from the same numbers", () => {
  const tiles = marketTiles(COINS, "vol");
  // Hyperliquid's own name, the mid (the live poll's price: no jump at its first answer), then 24H, volume and open
  // interest (USD, from the mark); no logo
  assert.deepEqual(tiles[0], {
    key: "BTC",
    label: "BTC",
    size: 17263466830.33125,
    change: 51666.5 / 57482 - 1,
    logo: false,
    tip: {
      value: "BTC $51,667",
      rows: [
        { a: "24H", b: "-10.12%" },
        { a: "Volume 24H", b: "$17.3B" },
        { a: "Open interest", b: "$2.26B" },
      ],
    },
  });
  assert.equal(marketTiles(COINS, "oi")[0].size, 43651.50752 * 51667);
  // a k perp: its price per 1,000 of the token, and the tooltip says so; no other perp has that line
  assert.deepEqual(tiles.find((t) => t.key === "kPEPE").tip, {
    value: "kPEPE $0.003264",
    name: "Per 1,000 PEPE",
    rows: [
      { a: "24H", b: "-1.27%" },
      { a: "Volume 24H", b: "$23.6M" },
      { a: "Open interest", b: "$12.9M" },
    ],
  });
  assert.deepEqual(tiles.filter((t) => t.tip.name).map((t) => t.tip.name).sort(), ["Per 1,000 BONK", "Per 1,000 FLOKI", "Per 1,000 LUNC", "Per 1,000 NEIRO", "Per 1,000 PEPE", "Per 1,000 SHIB"]);
  // the table: perp, 24H, volume, open interest, price
  const rows = marketTable(COINS);
  assert.equal(rows.length, 179);
  assert.deepEqual(rows.slice(0, 3), [
    ["BTC", "-10.12%", "17.3B", "2.26B", "51,667"],
    ["ETH", "-2.54%", "2.96B", "1.19B", "1,574"],
    ["ZEC", "+20.68%", "1.42B", "318M", "898.93"],
  ]);
  assert.deepEqual(rows.find((r) => r[0] === "kPEPE"), ["kPEPE", "-1.27%", "23.6M", "12.9M", "0.003264"]);
  // the stat tiles: up of all shown, weighted by the size the map shows, the largest move of a perp with $10M or more of
  // 24H volume (STRK; STABLE's larger move was on $1.9M, see the floor's own test)
  const st = marketStats(COINS);
  assert.equal(st.up, 31);
  assert.equal(st.known, 179);
  assert.ok(Math.abs(st.weighted - -0.0607663) < 1e-6);
  assert.deepEqual(st.top, { coin: "STRK", change: 0.3077858880778588 });
  assert.equal(st.pool, 24);
  assert.ok(Math.abs(marketStats(COINS, "oi").weighted - -0.0333366) < 1e-6);
  assert.deepEqual([weightedLabel("vol"), weightedLabel("oi")], ["Vol weighted", "OI weighted"]);
  assert.equal(
    marketAnswer(COINS, "vol"),
    "179 Hyperliquid perps with 24 hour volume, sized by 24 hour volume and coloured by 24 hour change: 31 of 179 rose, 24 hour volume weighted change -6.08%, largest move of a perp with $10M or more 24 hour volume STRK +30.78%.",
  );
  assert.equal(
    marketAnswer(COINS, "oi"),
    "179 Hyperliquid perps with 24 hour volume, sized by open interest and coloured by 24 hour change: 31 of 179 rose, open interest weighted change -3.33%, largest move of a perp with $10M or more 24 hour volume STRK +30.78%.",
  );
});

test("subnet heatmap: 132 tiles by market cap, each window's own edges, names on big tiles, the selected tile outlined", () => {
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
    // "No data" joins the legend only when a tile has no reading (1W: 3 subnets younger than the week)
    assert.equal(m.nodes.some((n) => n.t === "text" && n.s === "No data" && n.c === "t-tick"), nulls > 0);
    const sel = m.nodes.find((n) => n.t === "rect" && n.c === "hm-sel");
    const at = m.hits.find((h) => h.key === "sn64");
    assert.ok(sel && Math.abs(sel.x - (at.x + 1)) < 0.11 && Math.abs(sel.w - (at.w - 2)) < 0.11);
  }
  const m = layoutHeatmap(subnetTiles(SUBNETS, "1d"), 1000, { steps: SUBNET_STEPS["1d"], caption: "1D change" });
  const sn51 = m.nodes.find((n) => n.t === "g" && n.k === "sn51");
  assert.deepEqual(sn51.kids.slice(1).map((t) => t.s), ["SN51", "lium.io", "-1.8%"]);
  assert.ok(m.logos.some((l) => l.key === "sn51"));
  // never "0%" on a coloured tile: a tile too narrow for one decimal (SN2's +0.23%, teal) shows its first line, and its
  // logo where that fits (79 logos, 4 more than when SN2, SN22 and SN18 read "0%" on grey); the tooltip and the table
  // give the change
  assert.equal(m.logos.length, 79);
  for (const g of m.nodes.filter((n) => n.t === "g")) {
    const zero = g.kids.some((k) => k.t === "text" && (k.s === "0%" || k.s === "0.0%"));
    if (zero) assert.equal(g.kids[0].c, "hm-t hm-s3", `${g.k} reads zero on a coloured tile`);
  }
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

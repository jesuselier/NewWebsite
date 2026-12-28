// The heatmaps' Bubbles view (Jesus, Dec 16, 2026: "A good idea could be having a toggle on the heat map & when you
// press it make it into one of those bubblemaps with the bubbles moving, you can move them around", "Like this one"
// (banterbubbles.com), "You can also have an Ad bubble for BTCC", "20% deposit bonus up to $30,000"). The pure part
// (lib/hub/charts/bubbles.ts and bubbleView.ts) on real data: Hyperliquid's perps of Dec 4 and Dec 14, 2026 and the 132
// subnets of block 9,645,845, at the hub's plot widths. Which tiles become bubbles and how big, the first packing, the
// physics (drift, fling, walls, collisions, drag, reduced motion), the labels that fit a circle, the ad bubble, the rim
// colours, the View switch and its stored choice, and the guards on the new files (no dependency, no request-time API,
// the Bubbles code in its own lazy chunk). The TSX cannot be loaded by Node's type stripping, so those are read.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseMarks } from "../lib/hub/hyperliquid.ts";
import { marketCoins } from "../lib/hub/market.ts";
import {
  MARKET_STEPS,
  SUBNET_STEPS,
  heatHeights,
  heatLegend,
  heatStep,
  labelWidth,
  layoutHeatmap,
  marketTiles,
  subnetTiles,
} from "../lib/hub/charts/heatmap.ts";
import { HEAT_VIEWS, HEAT_VIEW_KEYS, BUBBLE_AD_HOW, BUBBLE_DESK_H, HEAT_VIEW_DEFAULTS, bubbleHeight, bubbleHow, bubbleTier, parseHeatView } from "../lib/hub/charts/bubbleView.ts";
import {
  CAP_LEAD,
  H_STEP,
  K_HOLD,
  K_MAX,
  bubbleAnswer,
  capScale,
  homeAt,
  keepScale,
  relaxPack,
  repack,
  bubbleArea,
  bubbleLines,
  bubbleRadius,
  bubbleSet,
  chordAt,
  emptiestPoint,
  fillTarget,
  flingVelocity,
  innerRadius,
  isSettled,
  makeBody,
  moveWeight,
  pickBubble,
  ruleWeight,
  shownMove,
  sizeRule,
  seedPack,
  solveScale,
  step,
  worstOverlap,
} from "../lib/hub/charts/bubbles.ts";
import { BTCC_AD, EXCHANGES, EXCHANGE_LINK_NOTE } from "../lib/hub/exchanges.ts";
import { adLogo } from "../lib/hub/charts/bubbleAd.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const fx = (f) => new URL(`./fixtures/hub/${f}`, import.meta.url);
const HUB = "app/(swarm)/swarm/hub/";
const C = `${HUB}_components/charts/`;
const NEW_FILES = [
  "lib/hub/charts/bubbles.ts",
  "lib/hub/charts/bubbleView.ts",
  "lib/hub/charts/bubbleGovernor.ts",
  "lib/hub/charts/bubbleAd.ts",
  `${C}BubbleField.tsx`,
  `${C}bubbleDraw.ts`,
  `${HUB}_components/viewStore.ts`,
];
/** A source without its comments: the doc comments may say what the code never does. */
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const COINS = (f) => marketCoins(parseMarks(JSON.parse(gunzipSync(readFileSync(fx(f))).toString("utf8"))).coins);
const ITEMS = JSON.parse(readFileSync(fx("bt-heatmap-items-2026-12-04.json"), "utf8")).items;
const CASES = [
  ...["hl-meta-ctxs-2026-12-04.json.gz", "hl-meta-ctxs-2026-12-14.json.gz"].flatMap((f) =>
    ["vol", "oi"].map((by) => ({ name: `${f.slice(13, 23)} ${by}`, tiles: marketTiles(COINS(f), by), steps: MARKET_STEPS, mkt: true })),
  ),
  ...["1h", "1d", "1w"].map((w) => ({ name: `sn ${w}`, tiles: subnetTiles(ITEMS, w), steps: SUBNET_STEPS[w], mkt: false })),
];
const WIDTHS = [1000, 760, 324, 286];
/** The hub page's own tiles on Dec 16, 2026 (the local server's build and regeneration of main; tests/hub-bubble-size.test.mjs). */
const LIVE = JSON.parse(gunzipSync(readFileSync(fx("bubble-live-2026-12-16.json.gz"))).toString("utf8")).reads.flatMap((r) =>
  r.cases.map((c) => ({
    name: `${r.at} ${c.kind} ${c.win}`,
    tiles: c.tiles.map(([key, size, change, text]) => ({ key, label: key, size, change, ...(text ? { text } : {}) })),
    must: c.must,
    mkt: c.kind === "mkt",
  })),
);

/** The field the view lays out at a plot width (BubbleField's path): the set, the size rule, the weights, the scale and
 * the radii (the ad's last). */
function field(c, W, must = []) {
  const tier = bubbleTier(W);
  const H = tier.h;
  const set = bubbleSet(c.tiles, tier.n, must);
  const adArea = c.mkt ? Math.PI * tier.adR ** 2 : 0;
  const rule = sizeRule(set.map((t) => (t.text ? 0 : shownMove(t.change))), tier, W, H, adArea);
  const ws = set.map((t) => (t.text ? 0 : ruleWeight(t.change, rule)));
  const k = solveScale(ws, tier, W, H, adArea);
  const rs = ws.map((w) => bubbleRadius(w, k, tier));
  const keys = set.map((t) => t.key);
  const radii = c.mkt ? [...rs, tier.adR] : rs;
  const allKeys = c.mkt ? [...keys, "ad"] : keys;
  return { tier, H, set, rule, ws, adArea, k, rs, keys, radii, allKeys };
}

function packedWorld(c, W) {
  const f = field(c, W);
  const pos = seedPack(f.radii, f.allKeys, W, f.H, c.mkt ? "mkt" : "sn");
  const bodies = pos.map((p, i) => makeBody(f.allKeys[i], p.x, p.y, f.radii[i], f.allKeys[i] === "ad"));
  return { W, H: f.H, t: 0, bodies, reduced: false };
}

const inside = (w, b, eps = 1e-6) => b.x >= b.r - eps && b.x <= w.W - b.r + eps && b.y >= b.r - eps && b.y <= w.H - b.r + eps;

test("tiers: 100 bubbles from 880 px, 45 from 600, 30 under; a 20 px floor, a cap of a quarter of the short side", () => {
  const at = (w) => bubbleTier(w);
  assert.deepEqual([599, 600, 879, 880, 1518].map((w) => at(w).n), [30, 45, 45, 100, 100]);
  assert.deepEqual([599, 600, 879, 880].map((w) => at(w).fill), [0.56, 0.6, 0.6, 0.6]);
  assert.deepEqual([599, 600, 879, 880].map((w) => at(w).adR), [52, 56, 56, 60]);
  for (const w of [240, 286, 324, 599, 600, 760, 879]) {
    const t = at(w);
    assert.equal(t.rMin, 20);
    assert.equal(t.h, heatHeights(w).tiles, "tablets and phones: the field is the tiles' height, so the switch moves nothing");
    assert.equal(t.rMax, Math.round(0.24 * Math.min(w, t.h)), `${w}`);
  }
  // desktop (Dec 16, 2026, "it should expand a bit"): taller than the tiles' 384, half the plot's width in 560 to 640
  assert.deepEqual([...BUBBLE_DESK_H], [560, 640]);
  assert.deepEqual([880, 1000, 1038, 1120, 1174, 1280, 1518, 1920].map(bubbleHeight), [560, 560, 560, 560, 587, 640, 640, 640]);
  for (const w of [880, 1000, 1038, 1174, 1518, 1920]) {
    const t = at(w);
    assert.equal(t.rMin, 20);
    assert.equal(t.h, bubbleHeight(w));
    assert.ok(t.h > heatHeights(w).tiles, `${w}: taller than the tiles`);
    assert.equal(t.rMax, Math.round(0.24 * Math.min(w, t.h)), `${w}`);
  }
});

test("moveWeight: the move in percent at its one shown decimal to the power p (the square root by default); 0 for none", () => {
  assert.equal(moveWeight(0.0123), Math.sqrt(1.2));
  assert.equal(moveWeight(0.0123, 0.5), Math.sqrt(1.2));
  assert.equal(moveWeight(0.5, 0.25), Math.pow(50, 0.25));
  assert.equal(shownMove(-0.01234), 1.2);
  for (const x of [0, null, undefined, NaN, 0.00004, Infinity]) assert.equal(moveWeight(x), 0, String(x));
  for (const x of [0, null, undefined, NaN, 0.00004, Infinity]) assert.equal(moveWeight(x, 0.3), 0, String(x));
  for (const x of [0.0123, 0.5, 0.0004, 0.12345]) assert.equal(moveWeight(x), moveWeight(-x));
});

test("solveScale: the circles fill the tier's share (less the ad) unless that would hold two at the cap; area by the move", () => {
  let capBound = 0;
  for (const c of CASES) {
    for (const W of WIDTHS) {
      const f = field(c, W);
      const id = `${c.name} @${W}`;
      const target = fillTarget(f.tier, W, f.H, f.adArea);
      const area = bubbleArea(f.ws, f.k, f.tier);
      const cap = capScale(f.ws, f.tier);
      assert.ok(f.k <= cap + 1e-9, `${id}: k ${f.k} above the cap's ${cap}`);
      if (f.k > 0 && f.k < cap - 1e-9) assert.ok(Math.abs(area / target - 1) < 0.01, `${id}: ${area} vs ${target}`);
      else if (f.k > 0) {
        capBound++;
        assert.ok(area <= target * 1.0001, `${id}: held by the cap, under the target`);
      }
      for (const r of f.rs) assert.ok(r >= f.tier.rMin - 1e-9 && r <= f.tier.rMax + 1e-9, `${id}: r ${r}`);
      // at most one bubble at the cap, and it at least CAP_LEAD times the next (the review's five equal 1H leaders)
      const desc = [...f.rs].sort((a, b) => b - a);
      assert.ok(desc.filter((r) => r >= f.tier.rMax - 1e-6).length <= 1, `${id}: ${desc.slice(0, 5).map((r) => r.toFixed(1))}`);
      if (desc[0] >= f.tier.rMax - 1e-6 && desc.length > 1) assert.ok(desc[0] >= CAP_LEAD * desc[1] - 1e-6, `${id}: capped ${desc[0]} vs ${desc[1]}`);
      // monotone in the move
      const byW = f.ws.map((w, i) => [w, f.rs[i]]).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < byW.length; i++) assert.ok(byW[i][1] >= byW[i - 1][1] - 1e-9, `${id}: radius falls as the move grows`);
      // two bubbles off the floor and cap: their areas in the ratio of their shown moves to the power 2p (the field's
      // size rule; 1 for area by the move)
      const free = f.set.map((t, i) => ({ t, r: f.rs[i], w: f.ws[i] })).filter((x) => x.r > f.tier.rMin + 1e-6 && x.r < f.tier.rMax - 1e-6 && x.w > f.rule.floor);
      if (free.length >= 2) {
        const [a, b] = [free[0], free[free.length - 1]];
        const mv = (t) => Number((Math.abs(t.change) * 100).toFixed(1));
        const ratio = (a.r * a.r) / (b.r * b.r) / Math.pow(mv(a.t) / mv(b.t), 2 * f.rule.p);
        assert.ok(Math.abs(ratio - 1) < 0.01, `${id}: area ratio ${ratio}`);
      }
    }
  }
  // the cap rule is exercised: with area by the move (p 0.5) some real fields are held by it (the size rule then squeezes
  // the moves until they fill: tests/hub-bubble-size.test.mjs)
  for (const c of [...CASES, ...LIVE]) {
    for (const W of [...WIDTHS, 1518]) {
      const tier = bubbleTier(W);
      const ws = bubbleSet(c.tiles, tier.n, c.must).map((t) => (t.text ? 0 : moveWeight(t.change)));
      const k = solveScale(ws, tier, W, tier.h, c.mkt ? Math.PI * tier.adR ** 2 : 0);
      if (k > 0 && Math.abs(k - capScale(ws, tier)) < 1e-9 * k) capBound++;
    }
  }
  assert.ok(capBound > 0, "no field held by the cap");
});

test("bubbleSet: the named movers, then the n largest by the tiles' size, in size order; no reading out, a new subnet in, never the ad", () => {
  const T = (key, size, change, text) => ({ key, label: key, size, change, text });
  const tiles = [T("a", 5, 0.01), T("b", 9, null), T("c", 5, -0.02), T("d", 7, null, "new"), T("e", 0, 0.1), T("f", 8, NaN), T("g", 3, 0)];
  assert.deepEqual(bubbleSet(tiles, 10).map((t) => t.key), ["d", "a", "c", "g"]);
  assert.deepEqual(bubbleSet(tiles, 2).map((t) => t.key), ["d", "a"]);
  assert.deepEqual(bubbleSet(tiles, 0), []);
  // the movers first (in their order, as many as fit), the rest by size; listed in size order; one without a reading,
  // or unknown, is not taken
  assert.deepEqual(bubbleSet(tiles, 2, ["g"]).map((t) => t.key), ["d", "g"]);
  assert.deepEqual(bubbleSet(tiles, 2, ["g", "c", "a"]).map((t) => t.key), ["c", "g"]);
  assert.deepEqual(bubbleSet(tiles, 3, ["b", "zz", "g"]).map((t) => t.key), ["d", "a", "g"]);
  // the subnet fixture: the largest 1D move (10K τ cap or more) outside the 30 largest by cap; named, it is in
  const sn = CASES.find((c) => c.name === "sn 1d");
  const byCap = new Set(bubbleSet(sn.tiles, 30).map((t) => t.key));
  const top = sn.tiles.filter((t) => t.size >= 10_000 && Number.isFinite(t.change) && !byCap.has(t.key)).sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
  assert.ok(top && Math.abs(top.change) > 0.05, "the fixture's case: a mover over 5% that cap alone leaves out");
  const withTop = bubbleSet(sn.tiles, 30, [top.key]);
  assert.equal(withTop.length, 30);
  assert.ok(withTop.some((t) => t.key === top.key));
  for (const c of CASES) {
    const set = bubbleSet(c.tiles, 60);
    assert.ok(set.length > 0 && set.length <= 60, c.name);
    assert.ok(!set.some((t) => t.key === "ad" || /btcc/i.test(t.label)), `${c.name}: the ad is never a tile`);
    for (let i = 1; i < set.length; i++) assert.ok(set[i].size <= set[i - 1].size, c.name);
  }
});

test("seedPack: deterministic, inside the walls, no overlap (the ad's circle included), quick, by width", () => {
  for (const c of CASES) {
    for (const W of WIDTHS) {
      const f = field(c, W);
      const id = `${c.name} @${W}`;
      const t0 = performance.now();
      const a = seedPack(f.radii, f.allKeys, W, f.H, c.mkt ? "mkt" : "sn");
      const ms = performance.now() - t0;
      // generous (Node on a busy runner): the prototype's worst was 29 ms
      assert.ok(ms < 250, `${id}: ${ms.toFixed(1)} ms`);
      assert.deepEqual(seedPack(f.radii, f.allKeys, W, f.H, c.mkt ? "mkt" : "sn"), a, `${id}: same input, same field`);
      const bodies = a.map((p, i) => makeBody(f.allKeys[i], p.x, p.y, f.radii[i]));
      for (const b of bodies) assert.ok(inside({ W, H: f.H }, b), `${id}: ${b.key} outside`);
      assert.ok(worstOverlap(bodies) <= 1, `${id}: overlap ${worstOverlap(bodies)}`);
    }
  }
  const c = CASES[0];
  const f = field(c, 1000);
  const g = field(c, 760);
  assert.notDeepEqual(seedPack(f.radii, f.allKeys, 1000, f.H, "mkt"), seedPack(g.radii, g.allKeys, 760, g.H, "mkt"));
});

test("wander: a lone bubble floats at 3 to 5 px/s, never more than 20 px from home, scaled down by a short side under 384 px", () => {
  for (const [W, H] of [
    [1000, 384],
    [324, 472],
    [1518, 640],
  ]) {
    const w = { W, H, t: 0, bodies: [makeBody("BTC", W / 2, H / 2, 20)], reduced: false };
    // the taller desktop field wanders as the 384 px one (homeAt): more would knock its 100 bubbles into each other
    const sc = Math.min(1, Math.min(W, H) / 384);
    let sum = 0;
    let n = 0;
    let far = 0;
    for (let i = 0; i < 120 * 60; i++) {
      step(w);
      far = Math.max(far, Math.hypot(w.bodies[0].x - W / 2, w.bodies[0].y - H / 2));
      if (i >= 120 * 5) {
        sum += Math.hypot(w.bodies[0].vx, w.bodies[0].vy);
        n++;
      }
    }
    const mean = sum / n / sc;
    assert.ok(mean >= 3 && mean <= 5, `${W}x${H}: ${mean.toFixed(2)} px/s`);
    assert.ok(far <= 20 * sc, `${W}x${H}: ${far.toFixed(1)} px from home`);
    assert.ok(inside(w, w.bodies[0]));
  }
});

test("fling: 900 px/s glides 110 to 220 px, then floats home: within 12 px in 4 s", () => {
  const b = makeBody("ETH", 100, 192, 20);
  b.fx = 900;
  const w = { W: 1000, H: 384, t: 0, bodies: [b], reduced: false };
  let far = 0;
  for (let i = 0; i < 120 * 4; i++) {
    step(w);
    far = Math.max(far, b.x - 100);
  }
  assert.ok(far >= 110 && far <= 220, `travelled ${far.toFixed(1)} px`);
  const h = homeAt(w, b);
  assert.ok(Math.hypot(b.x - h.x, b.y - h.y) <= 12, `${Math.hypot(b.x - h.x, b.y - h.y).toFixed(1)} px from home`);
});

test("re-pack: the three largest dragged across the field float home; the holes close within 3 s, nothing overlaps", () => {
  // the largest empty circle in the field (px): the review measured 104 px 2 s after such drags, 89 px after 10 s
  const hole = (w) => {
    let best = 0;
    for (let x = 4; x < w.W; x += 6)
      for (let y = 4; y < w.H; y += 6) {
        let g = Math.min(x, y, w.W - x, w.H - y);
        for (const b of w.bodies) {
          g = Math.min(g, Math.hypot(b.x - x, b.y - y) - b.r);
          if (g <= best) break;
        }
        if (g > best) best = g;
      }
    return best;
  };
  for (const [c, W] of [
    [CASES[0], 1000],
    [CASES[5], 1000],
    [CASES[0], 324],
  ]) {
    const w = packedWorld(c, W);
    for (let i = 0; i < 120; i++) step(w);
    const before = hole(w);
    for (const b of [...w.bodies].filter((x) => !x.ad).sort((a, b) => b.r - a.r).slice(0, 3)) {
      const dir = b.x < W / 2 ? 1 : -1;
      b.hold = 2;
      for (let i = 0; i < 60; i++) {
        b.tx = b.x + (dir * 0.45 * W) / 60;
        b.ty = b.y;
        step(w);
      }
      b.hold = 0;
      b.fx = dir * 300;
      b.fy = 0;
    }
    for (let i = 0; i < 120 * 3; i++) step(w);
    const after = hole(w);
    console.log(`${c.name} @${W}: hole ${before.toFixed(0)} px before, ${after.toFixed(0)} px 3 s after`);
    assert.ok(after <= before + 16 * (Math.min(W, w.H) / 384), `${c.name} @${W}: hole ${before.toFixed(0)} px before, ${after.toFixed(0)} px 3 s after`);
    for (let i = 0; i < 120 * 2; i++) step(w);
    assert.ok(worstOverlap(w.bodies) <= 1, `${c.name} @${W}: overlap ${worstOverlap(w.bodies)}`);
    for (const b of w.bodies) assert.ok(inside(w, b), `${c.name} @${W}: ${b.key}`);
  }
});

test("repack: new homes clear of each other at the target radii, from where the bodies are; relaxPack keeps a packed field", () => {
  const w = packedWorld(CASES[0], 1000);
  // a new window: the bubbles take each other's sizes (the same fill), so the old homes overlap
  const free = w.bodies.filter((b) => !b.ad);
  const rs = free.map((b) => b.rT);
  free.forEach((b, i) => (b.rT = rs[(i + 7) % rs.length]));
  let before = 0;
  for (let i = 0; i < free.length; i++) for (let j = i + 1; j < free.length; j++) before = Math.max(before, free[i].rT + free[j].rT - Math.hypot(free[i].hx - free[j].hx, free[i].hy - free[j].hy));
  assert.ok(before > 10, `the case: homes overlap ${before.toFixed(1)} px`);
  repack(w);
  let worst = 0;
  for (let i = 0; i < w.bodies.length; i++)
    for (let j = i + 1; j < w.bodies.length; j++) {
      const a = w.bodies[i];
      const b = w.bodies[j];
      worst = Math.max(worst, a.rT + b.rT - Math.hypot(a.hx - b.hx, a.hy - b.hy));
    }
  assert.ok(worst <= 1, `homes overlap ${worst}`);
  for (const b of w.bodies) assert.ok(b.hx >= b.rT - 1e-6 && b.hx <= w.W - b.rT + 1e-6 && b.hy >= b.rT - 1e-6 && b.hy <= w.H - b.rT + 1e-6, b.key);
  // a field already clear stays where it is
  const x = [100, 300];
  const y = [100, 100];
  assert.deepEqual(relaxPack(x, y, [40, 40], 1000, 384), [
    { x: 100, y: 100 },
    { x: 300, y: 100 },
  ]);
});

test("keepScale: a live price keeps the scale within K_HOLD of the new one, never with two at the cap", () => {
  const tier = { rMin: 20, rMax: 92 };
  assert.deepEqual(K_HOLD, [0.9, 1.08]);
  assert.equal(keepScale(10, 10.5, [1, 2], tier), true);
  assert.equal(keepScale(10, 11, [1, 2], tier), false);
  assert.equal(keepScale(10, 8.9, [1, 2], tier), false);
  assert.equal(keepScale(10, 10, [9.5, 9.3, 1], tier), false, "two at the cap");
  assert.equal(keepScale(10, 10, [9.5, 2, 1], tier), true);
  assert.equal(keepScale(0, 0, [0, 0], tier), true);
  assert.equal(capScale([0, 0], tier), K_MAX);
  assert.equal(capScale([4], tier), 92 / 4);
  assert.equal(capScale([4, 3, 1], tier), 92 / (CAP_LEAD * 3));
});

test("a packed field and a hard fling: no bubble ever leaves the field, the overlaps settle", () => {
  for (const [c, W] of [
    [CASES[0], 1000],
    [CASES[4], 1000],
    [CASES[0], 324],
    [CASES[5], 286],
  ]) {
    const w = packedWorld(c, W);
    w.bodies[0].fx = 1000;
    w.bodies[0].fy = -600;
    w.bodies[1].fx = -900;
    for (let i = 0; i < 120 * 5; i++) {
      step(w);
      for (const b of w.bodies) assert.ok(inside(w, b), `${c.name} @${W}: ${b.key} out at step ${i}`);
    }
    assert.ok(worstOverlap(w.bodies) <= 0.5, `${c.name} @${W}: ${worstOverlap(w.bodies)}`);
  }
});

test("a radius change eases: at most 0.5 px a step, there within 3 s", () => {
  const b = makeBody("SOL", 500, 192, 20);
  b.rT = 45;
  const w = { W: 1000, H: 384, t: 0, bodies: [b], reduced: false };
  let prev = b.r;
  for (let i = 0; i < 360; i++) {
    step(w);
    assert.ok(Math.abs(b.r - prev) <= 0.5, `step ${i}: ${b.r - prev}`);
    prev = b.r;
  }
  assert.ok(Math.abs(b.r - b.rT) <= 0.5, `${b.r}`);
});

test("drag: a dragged bubble sits on its target, held inside the walls; its neighbours give way, it does not", () => {
  const a = makeBody("A", 300, 192, 40);
  const n = makeBody("B", 380, 192, 40);
  const w = { W: 1000, H: 384, t: 0, bodies: [a, n], reduced: false };
  a.hold = 2;
  a.tx = 340;
  a.ty = 200;
  step(w);
  assert.deepEqual([a.x, a.y], [340, 200]);
  assert.ok(n.x > 380, "the neighbour was pushed");
  a.tx = -50;
  a.ty = 9999;
  step(w);
  assert.deepEqual([a.x, a.y], [40, 384 - 40], "clamped to the walls");
});

test("reduced motion: a packed field is still within a second, no drift", () => {
  const w = packedWorld(CASES[0], 1000);
  w.reduced = true;
  const before = w.bodies.map((b) => [b.x, b.y]);
  for (let i = 0; i < 120; i++) step(w);
  assert.ok(isSettled(w));
  const moved = Math.max(...w.bodies.map((b, i) => Math.hypot(b.x - before[i][0], b.y - before[i][1])));
  assert.ok(moved < 1, `moved ${moved} px`);
  // no drift: nothing gains speed; what moves is the last of the packing's 2 px gaps easing out, under a pixel in all
  const mid = w.bodies.map((b) => [b.x, b.y]);
  for (let i = 0; i < 600; i++) {
    step(w);
    for (const b of w.bodies) assert.equal(Math.hypot(b.vx, b.vy), 0, b.key);
  }
  const after = Math.max(...w.bodies.map((b, i) => Math.hypot(b.x - mid[i][0], b.y - mid[i][1])));
  assert.ok(after < moved && after < 1, `then ${after} px`);
});

test("determinism and repair: the same world twice is the same after 5 s; a NaN place is put back in the field", () => {
  const a = packedWorld(CASES[0], 760);
  const b = packedWorld(CASES[0], 760);
  a.bodies[3].fx = 700;
  b.bodies[3].fx = 700;
  for (let i = 0; i < 600; i++) {
    step(a);
    step(b);
  }
  assert.deepEqual(a, b);
  a.bodies[5].x = NaN;
  a.bodies[6].vy = Infinity;
  step(a);
  for (const x of [a.bodies[5], a.bodies[6]]) {
    assert.ok(Number.isFinite(x.x) && Number.isFinite(x.y) && Number.isFinite(x.vx) && Number.isFinite(x.vy), x.key);
    assert.ok(inside(a, x), x.key);
  }
  assert.equal(H_STEP, 1 / 120);
});

test("pickBubble: the largest under the point; never the ad, never one fading out", () => {
  const big = makeBody("big", 100, 100, 50);
  const small = makeBody("small", 120, 100, 20);
  const ad = makeBody("ad", 300, 100, 60, true);
  const gone = makeBody("gone", 500, 100, 30);
  gone.aT = 0;
  const w = { bodies: [small, big, ad, gone] };
  assert.equal(pickBubble(w, 120, 100), big);
  assert.equal(pickBubble(w, 300, 100), null);
  assert.equal(pickBubble(w, 500, 100), null);
  assert.equal(pickBubble(w, 900, 100), null);
});

test("flingVelocity: the mean over the last 80 ms (or from the sample before), none after a 60 ms pause, at most 1,000 px/s", () => {
  const s = [
    { t: 0, x: 0, y: 0 },
    { t: 100, x: 10, y: 0 },
    { t: 140, x: 30, y: 0 },
    { t: 180, x: 50, y: 10 },
  ];
  assert.deepEqual(flingVelocity(s, 180), { vx: 500, vy: 125 });
  assert.deepEqual(flingVelocity(s, 241), { vx: 0, vy: 0 });
  assert.deepEqual(flingVelocity(s.slice(0, 1), 0), { vx: 0, vy: 0 });
  // a pointer that reports every 50 ms (a slow screen): measured from the sample before the window, if under 150 ms old
  const slow = [
    { t: 0, x: 0, y: 0 },
    { t: 50, x: 10, y: 0 },
    { t: 100, x: 20, y: 0 },
  ];
  assert.deepEqual(flingVelocity(slow, 150), { vx: 200, vy: 0 });
  assert.deepEqual(flingVelocity([{ t: 0, x: 0, y: 0 }, { t: 160, x: 50, y: 0 }], 200), { vx: 0, vy: 0 });
  const fast = flingVelocity(
    [
      { t: 0, x: 0, y: 0 },
      { t: 10, x: 100, y: 0 },
    ],
    10,
  );
  assert.ok(Math.abs(Math.hypot(fast.vx, fast.vy) - 1000) < 1e-9 && fast.vx > 0);
});

test("emptiestPoint: a new bubble's place is inside the field and clear of every bubble when there is room", () => {
  for (const [c, W] of [
    [CASES[0], 1000],
    [CASES[4], 760],
    [CASES[0], 324],
  ]) {
    const w = packedWorld(c, W);
    w.bodies.splice(0, 6); // room for one
    const r = 20;
    const p = emptiestPoint(w, r);
    assert.ok(p.x >= r && p.x <= w.W - r && p.y >= r && p.y <= w.H - r, `${c.name} @${W}`);
    for (const b of w.bodies) assert.ok(Math.hypot(b.x - p.x, b.y - p.y) >= b.r + r - 1e-6, `${c.name} @${W}: on ${b.key}`);
  }
});

test("labels: every line fits the circle at its top and bottom, never n/a; the change names the tile's shade", () => {
  let shown = 0;
  let all = 0;
  for (const c of CASES) {
    for (const W of WIDTHS) {
      const f = field(c, W);
      f.set.forEach((t, i) => {
        const r = f.rs[i];
        const L = bubbleLines(t, r, c.steps, !c.mkt);
        const ri = innerRadius(r);
        const id = `${c.name} @${W} ${t.key} r${r.toFixed(1)}`;
        const fits = (s, size, top) => labelWidth(s, size) <= Math.min(chordAt(ri, top), chordAt(ri, top + size)) + 1e-9;
        all++;
        if (L.label) {
          shown++;
          assert.ok(fits(L.label, L.f, L.y.label), `${id}: label "${L.label}"`);
        }
        if (L.name) assert.ok(fits(L.name, L.fn, L.y.name), `${id}: name "${L.name}"`);
        if (L.logo) assert.ok(chordAt(ri, L.y.logo) >= L.logo && chordAt(ri, L.y.logo + L.logo) >= L.logo, `${id}: logo`);
        for (const s of [L.label, L.name, L.change]) assert.ok(!/\bn\/a\b/i.test(s), `${id}: "${s}"`);
        if (L.change) {
          assert.ok(fits(L.change, L.fc, L.y.change), `${id}: change "${L.change}"`);
          if (!t.text) {
            const back = Number(L.change.replace(/[%,+]/g, "").replace("−", "-")) / 100;
            assert.equal(heatStep(back, c.steps), heatStep(t.change, c.steps), `${id}: "${L.change}" names another shade`);
          }
        }
      });
    }
  }
  // the prototype: every bubble at its solved radius shows at least its label
  assert.equal(shown, all);
});

test("the ad: AD, BTCC's logo and the offer fit its circle (60 px, 56 on tablets, 52 on phones), 3 px above its centre; the word in the logo's place too (forced colours)", () => {
  const css = read(`${HUB}charts-heatmap.css`);
  assert.match(css, /\.hm \.bb-ad-chip \{[^}]*font: 700 9px\/1 /);
  assert.match(css, /\.hm \.bb-ad-n \{ font: 700 13px\/1\.1 /);
  assert.match(css, /\.hm \.bb-ad-l \{ font: 500 11px\/1\.15 /);
  assert.match(css, /\.hm \.bb-ad-big \{ font: 700 17px\/1\.15 /);
  assert.match(css, /\.hm \.bb-ad-n \{ font-size: 12px; \} \.hm \.bb-ad-l \{ font-size: 10px; \} \.hm \.bb-ad-big \{ font-size: 14px; \}/);
  // the stack 3 px above the centre: 6 px of padding under it in a border-box circle, the lines centred in the rest
  assert.match(css, /\.hm \.bb-ad \{[^}]*box-sizing: border-box;[^}]*padding: 0 0 6px;[^}]*justify-content: center; gap: 1px;/);
  // the logo: its own proportions (height auto), 1 px above and under it, never squeezed
  assert.match(css, /\.hm \.bb-ad-logo \{ flex: none; margin: 1px 0; max-width: none; height: auto;/);
  for (const [r, sizes] of [
    [bubbleTier(1000).adR, [9, 13, 11, 11, 17]],
    [bubbleTier(700).adR, [9, 13, 11, 11, 17]],
    [bubbleTier(324).adR, [9, 12, 10, 10, 14]],
  ]) {
    const logo = adLogo(r);
    const big = logo.files[logo.files.length - 1];
    for (const word of [false, true]) {
      // the chip: 2 px padding and a 1 px border each side, 3 px under it; 1 px between the lines (the flex gap); the
      // logo its width, its height from the file's proportions, plus its margins
      const rows = [
        [BTCC_AD.chip, sizes[0], sizes[0] + 6 + 3, 8],
        word ? [BTCC_AD.name, sizes[1], sizes[1] * 1.1, 0] : [null, 0, (logo.w * big.h) / big.w + 2, 0],
        [BTCC_AD.lines[0], sizes[2], sizes[2] * 1.15, 0],
        [BTCC_AD.lines[1], sizes[3], sizes[3] * 1.15, 0],
        [BTCC_AD.lines[2], sizes[4], sizes[4] * 1.15, 0],
      ];
      const total = rows.reduce((a, x) => a + x[2], 0) + rows.length - 1;
      let y = -total / 2 - 3;
      // the amount's bottom no lower than with the typed name (13 px at 1.1, the stack centred): the logo's row is 3 px
      // taller, the stack 3 px higher
      if (!word) assert.ok(y + total <= (total - rows[1][2] + sizes[1] * 1.1) / 2, `r${r}: the stack's bottom ${(y + total).toFixed(1)}`);
      // clear of the rim's glow (innerRadius); the tablet's 56 px circle with the desktop's sizes clear of its ring
      // (r - 3): there the amount is 61 px wide, 6 px from the rim (measured in Chrome, Dec 16, 2026 mock), and
      // labelWidth's estimate runs about 10% wide
      const ri = r === 56 ? r - 3 : innerRadius(r);
      for (const [s, size, h, pad] of rows) {
        const w = s === null ? logo.w : labelWidth(s, size) + pad;
        // the logo's box is its ink's box: it keeps clear of the rim's glow as text does
        assert.ok(w <= Math.min(chordAt(ri, y), chordAt(ri, y + h)), `r${r}${word ? " (the word)" : ""}: "${s ?? "the logo"}" ${w.toFixed(1)} px at ${y.toFixed(1)}`);
        y += h + 1;
      }
    }
  }
});

test("the ad bubble: BTCC's own link, in a new tab, sponsored; one link, only in the crypto heatmap's Bubbles", () => {
  assert.equal(BTCC_AD.href, EXCHANGES.find((x) => x.name === "BTCC").href);
  assert.equal(BTCC_AD.name, "BTCC");
  assert.equal(BTCC_AD.chip, "AD");
  assert.equal(`${BTCC_AD.label}${EXCHANGE_LINK_NOTE}`, "Ad: BTCC, 20% deposit bonus up to $30,000 (opens in a new tab)");
  const field = code(`${C}BubbleField.tsx`);
  assert.equal(field.match(/<a\b/g)?.length, 1, "one link");
  const a = field.slice(field.indexOf("<a"), field.indexOf("</a>"));
  for (const s of ["href={BTCC_AD.href}", 'target="_blank"', 'rel="sponsored noopener noreferrer"', "aria-label={`${BTCC_AD.label}${EXCHANGE_LINK_NOTE}`}"]) {
    assert.ok(a.includes(s), s);
  }
  assert.equal(BTCC_AD.href, "https://keychain.club/jesusmartinez/JMCryptoxBTCC");
  // BTCC's logo in the name's place: our own files in a srcset, its size set (no shift when it loads), no alt (the link's
  // label names it); the name stays as a visually hidden word (screen readers, forced colours)
  const img = a.slice(a.indexOf("<img"), a.indexOf("/>", a.indexOf("<img")));
  for (const s of ['className="bb-ad-logo"', "src={logo.files[0].src}", "srcSet={logo.srcSet}", "width={logo.w}", "height={logo.h}", 'alt=""', 'decoding="async"']) {
    assert.ok(img.includes(s), `the logo's <img>: ${s}`);
  }
  assert.match(a, /<span className="bb-ad-n">\{BTCC_AD\.name\}<\/span>/, "the name as a word, not aria-hidden");
  assert.match(field, /const logo = adLogo\(tier\.adR\);/);
  assert.ok(a.indexOf("bb-ad-chip") < a.indexOf("<img") && a.indexOf("<img") < a.indexOf("bb-ad-l"), "AD, the logo, the offer");
  const css = read(`${HUB}charts-heatmap.css`);
  assert.match(css, /\.hm \.bb-ad\.is-cv > span, \.hm \.bb-ad\.is-cv > img \{ visibility: hidden; \}/, "drawn in the canvas: the link's own lines hidden");
  assert.match(css, /\.hm \.bb-ad > \.bb-ad-n \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\); \}/);
  const forced = css.slice(css.indexOf("@media (forced-colors: active)"));
  assert.match(forced, /\.hm \.bb-ad > \.bb-ad-logo \{ display: none; \}/, "forced colours: no white image");
  assert.match(forced, /\.hm \.bb-ad > \.bb-ad-n \{ position: static; width: auto; height: auto; overflow: visible; clip-path: none; \}/, "the word instead");
  assert.ok(!/close|dismiss/i.test(a), "no close button");
  // no URL literal in any new file: the ad's link is the BTCC row's
  for (const f of NEW_FILES) assert.ok(!/https?:\/\//.test(code(f)), `${f}: a URL literal`);
  // `ad: true` only in the crypto heatmap
  const hm = read(`${C}Heatmap.tsx`);
  const mkt = hm.slice(hm.indexOf("export function MarketHeatmapBody"), hm.indexOf("export function SubnetHeatmapBody"));
  assert.equal(hm.match(/\bad: true\b/g)?.length, 1);
  assert.ok(mkt.includes("ad: true"));
  // never counted: the answer counts only the set's tiles, and the set never holds it
  const set = bubbleSet(CASES[0].tiles, 60);
  assert.match(bubbleAnswer(set, { many: "perps", by: "24H volume", win: "24H" }), new RegExp(`^Bubbles for the ${set.length} largest perps by 24H volume\\. Largest 24H move: \\S+ [+−-][\\d.,]+%\\. (?:\\d+ of ${set.length}|None of ${set.length}) rose\\.$`));
});

test("bubbleAnswer: how many, by what, the largest move, how many rose", () => {
  const set = [
    { label: "BTC", change: 0.012 },
    { label: "ETH", change: -0.034 },
    { label: "SOL", change: 0.00004 },
  ];
  assert.equal(bubbleAnswer(set, { many: "perps", by: "24H volume", win: "24H" }), "Bubbles for the 3 largest perps by 24H volume. Largest 24H move: ETH -3.4%. 1 of 3 rose.");
  assert.equal(bubbleAnswer([{ label: "X", change: -0.01 }], { many: "subnets", by: "market cap", win: "1D" }), "Bubbles for the 1 largest subnets by market cap. Largest 1D move: X -1.0%. None of 1 rose.");
  assert.equal(
    bubbleAnswer(set, { many: "perps", by: "24H volume", win: "24H", movers: true }),
    "Bubbles for 3 perps: the Top mover, the Gainers and Losers and the largest by 24H volume. Largest 24H move: ETH -3.4%. 1 of 3 rose.",
  );
});

test("the legend: layoutHeatmap's legend is the old code's, node for node (heatLegendNodes, shared with the bubbles)", () => {
  // the legend as it was before the Bubbles view (847765b), copied: the refactor must not move a pixel
  const NA_GAP = 6;
  const NA_W = 24;
  const r1 = (v) => Math.round(v * 10) / 10;
  const oldLegend = (w, th, lh, caption, steps, anyNa) => {
    const nodes = [];
    const ly = th + (lh === 48 ? 22 : 10);
    let x0 = 0;
    if (lh === 48) {
      nodes.push({ t: "text", x: 0, y: th + 15, s: caption, c: "t-cap" });
    } else {
      nodes.push({ t: "text", x: 0, y: ly + 9, s: caption, c: "t-cap" });
      x0 = Math.ceil(labelWidth(caption, 12)) + 16;
    }
    const sw = Math.max(30, Math.min(56, Math.floor((w - x0 - (anyNa ? NA_GAP + NA_W : 0)) / 7)));
    for (let i = 0; i < 7; i++) nodes.push({ t: "rect", x: x0 + i * sw, y: ly, w: sw - 2, h: 10, rx: 2, c: `hm-k hm-s${i}` });
    for (const l of heatLegend(steps)) nodes.push({ t: "text", x: r1(x0 + l.at * sw - 1), y: ly + 24, s: l.s, c: "t-tick", a: "middle" });
    if (anyNa) {
      const x = x0 + 7 * sw + NA_GAP;
      nodes.push({ t: "rect", x, y: ly, w: NA_W - 2, h: 10, rx: 2, c: "hm-k hm-na" });
      nodes.push({ t: "text", x: r1(x + (NA_W - 2) / 2), y: ly + 24, s: "n/a", c: "t-tick", a: "middle" });
    }
    return nodes;
  };
  for (const c of CASES) {
    for (const W of [1000, 760, 324]) {
      const m = layoutHeatmap(c.tiles, W, { steps: c.steps, caption: "24H change", merge: W < 600, logos: !c.mkt });
      const { tiles: th, legend: lh } = heatHeights(W);
      const anyNa = m.nodes.some((n) => n.c === "hm-k hm-na");
      const legend = oldLegend(W, th, lh, "24H change", c.steps, anyNa);
      assert.deepEqual(m.nodes.slice(-legend.length), legend, `${c.name} @${W}`);
      assert.equal(m.h, th + lh);
    }
  }
});

// sRGB hex to OKLab (Björn Ottosson's matrices)
function oklab(hex) {
  const v = hex.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16) / 255);
  const [r, g, b] = v.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = hex.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test("rims: coral for a fall, teal for a rise, lighter for a bigger move, a grey flat; at least 3:1; nothing gold-like", () => {
  const css = read(`${HUB}charts-heatmap.css`);
  const tok = Object.fromEntries([...css.matchAll(/--(bb-[a-z0-9]+): (#[0-9A-F]{6});/gi)].map((m) => [m[1], m[2]]));
  const s = [0, 1, 2, 3, 4, 5, 6].map((i) => oklab(tok[`bb-s${i}`]));
  assert.ok(s[0].L > s[1].L && s[1].L > s[2].L, "coral: lighter for a bigger fall");
  assert.ok(s[4].L < s[5].L && s[5].L < s[6].L, "teal: lighter for a bigger rise");
  for (const i of [0, 1, 2]) assert.ok(s[i].h >= 15 && s[i].h <= 45, `s${i} hue ${s[i].h}`);
  for (const i of [4, 5, 6]) assert.ok(s[i].h >= 170 && s[i].h <= 200, `s${i} hue ${s[i].h}`);
  assert.ok(s[3].C < 0.03, "flat is grey");
  assert.ok(oklab(tok["bb-ad"]).C < 0.03, "the ad's rim is neutral");
  for (const [k, hex] of Object.entries(tok)) {
    const o = oklab(hex);
    assert.ok(!(o.h >= 60 && o.h <= 115 && o.C > 0.06), `${k} ${hex} is gold-like`);
    assert.ok(!/F5C542|D99A1E/i.test(hex), k);
    if (k !== "bb-core" && k !== "bb-field") assert.ok(contrast(hex, tok["bb-core"]) >= 3, `${k} on the core: ${contrast(hex, tok["bb-core"]).toFixed(2)}`);
  }
  // the legend's swatches are the rims
  for (let i = 0; i < 7; i++) assert.ok(css.includes(`.hm .bb-k.bb-s${i} { fill: var(--bb-s${i}); }`), `bb-s${i}`);
});

test("the View switch: Tiles first; the crypto heatmap opens on Bubbles, the subnet one on Tiles, a stored choice kept", () => {
  assert.deepEqual(HEAT_VIEWS.map((v) => [v.value, v.label]), [
    ["tiles", "Tiles"],
    ["bubbles", "Bubbles"],
  ]);
  assert.deepEqual({ ...HEAT_VIEW_DEFAULTS }, { mkt: "bubbles", sn: "tiles" });
  for (const kind of ["mkt", "sn"]) {
    for (const s of [null, "", "Bubbles", "x"]) assert.equal(parseHeatView(s, kind), HEAT_VIEW_DEFAULTS[kind], `${kind} ${s}`);
    for (const s of ["tiles", "bubbles"]) assert.equal(parseHeatView(s, kind), s, `${kind} ${s}`);
  }
  assert.deepEqual({ ...HEAT_VIEW_KEYS }, { mkt: "swarm-hub-view-mkt-v1", sn: "swarm-hub-view-sn-v1" });
  const store = code(`${HUB}_components/viewStore.ts`);
  assert.equal(store.match(/useSyncExternalStore\(subscribe\w*, read\w*, \(\) => "tiles"\)/g)?.length, 2, "the server and hydration render Tiles");
  assert.equal(store.match(/return HEAT_VIEW_DEFAULTS\[s\.kind\];/g)?.length, 1, "a blocked storage reads as no choice");
  // every localStorage access inside a try block
  const lines = store.split("\n");
  lines.forEach((l, i) => {
    if (!/localStorage/.test(l)) return;
    const before = lines.slice(Math.max(0, i - 3), i).join("\n");
    assert.match(before, /try \{\s*$/, `line ${i + 1}: ${l.trim()}`);
  });
  // a real radio group (Seg), first in each heatmap's controls
  const hm = read(`${C}Heatmap.tsx`);
  assert.ok(hm.includes('<Seg label="View" options={HEAT_VIEWS} value={view} onChange={onChange} />'));
  assert.equal(hm.match(/<ViewSwitch view=\{view\} onChange=\{\(v\) => setHeatView\("(mkt|sn)", v\)\} \/>/g)?.length, 2);
  assert.match(read(`${C}Seg.tsx`), /role="radiogroup"/);
});

test("no JavaScript: no switch, the tiles as they were", () => {
  const css = read(`${HUB}charts-heatmap.css`);
  assert.ok(css.includes("html:not([data-js]) .hm .hm-view { display: none; }"));
  // the How to read this lines and the c-unit for Bubbles only while it is shown; the server renders Tiles
  const hm = read(`${C}Heatmap.tsx`);
  // the crypto heatmap's: CoinGecko's coins (Dec 17, 2026), or the perps until CoinGecko's list arrives or while it
  // cannot be read
  assert.ok(
    hm.includes(
      '? [{ term: "Bubbles", text: coinBubbleHow(coinField.up, coinField.down, coinField.n) }, ...coinHow(coinField.asOf, coinField.n), { term: "Ad", text: COIN_AD_HOW }]',
    ),
  );
  assert.ok(
    hm.includes(
      ': [{ term: "Bubbles", text: bubbleHow("mkt") }, ...(cg.status === "down" ? [{ term: "CoinGecko", text: COIN_DOWN_HOW }] : []), { term: "Ad", text: BUBBLE_AD_HOW }]',
    ),
  );
  assert.ok(/\.\.\.\(view === "bubbles"\s*\? coinField\s*\?/.test(hm));
  assert.ok(hm.includes('...(view === "bubbles" ? [{ term: "Bubbles", text: bubbleHow("sn", win.label) }] : []),'));
  assert.ok(hm.includes('<p className="c-unit">Area: market cap</p>'));
});

test("the Bubbles code is its own chunk, loaded only while Bubbles is the view; client files say so", () => {
  const hm = read(`${C}Heatmap.tsx`);
  assert.ok(hm.includes('fieldLoad = import("./BubbleField").catch('));
  assert.ok(hm.includes("const field = { View: lazy(loadField) };"));
  // a failed chunk never takes the page down: an error boundary around the lazy view, its fallback the tiles
  assert.ok(/<FieldBoundary fallback=\{tilesFigure\} onFail=\{\(\) => dropHeatView\(bubbles\.kind\)\}>\s*<Suspense fallback=\{tilesFigure\}>\s*<field\.View /.test(hm));
  assert.ok(/static getDerivedStateFromError\(\)/.test(hm) && /componentDidCatch\(\) \{\s*resetField\(\);/.test(hm));
  assert.ok(hm.includes('import type { BubbleFieldProps } from "./BubbleField";'));
  const statics = /^import\s+(?!type\b)[^;]*from\s+"[^"]*(?:BubbleField|bubbleDraw)"/m;
  for (const f of [`${C}Heatmap.tsx`, `${HUB}_components/MarketHeatmap.tsx`, `${HUB}_components/SubnetHeatmap.tsx`, `${HUB}_components/viewStore.ts`, "lib/hub/charts/bubbleView.ts"]) {
    assert.ok(!statics.test(read(f)), `${f} imports the Bubbles code statically`);
  }
  assert.ok(read(`${C}BubbleField.tsx`).startsWith('"use client";'));
  assert.ok(read(`${HUB}_components/viewStore.ts`).startsWith('"use client";'));
});

test("no new dependency; the new files import only React, the hub's own modules and their neighbours", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(Object.keys(pkg.dependencies), [
    // the terminal's My wallet (Dec 28, 2026): an address checked and looked up in the visitor's own browser
    "@noble/hashes",
    "@polkadot-api/metadata-builders",
    "@polkadot-api/substrate-bindings",
    "@vercel/analytics",
    "next",
    "react",
    "react-dom",
  ]);
  assert.deepEqual(Object.keys(pkg.devDependencies), [
    "@tailwindcss/postcss",
    "@types/node",
    "@types/react",
    "@types/react-dom",
    "eslint",
    "eslint-config-next",
    "tailwindcss",
    "typescript",
  ]);
  for (const f of NEW_FILES) {
    for (const m of code(f).matchAll(/from\s+"([^"]+)"/g)) {
      assert.ok(/^(?:react|@\/lib\/hub\/.+|\.\.?\/.+)$/.test(m[1]), `${f}: ${m[1]}`);
      assert.ok(!/d3|matter/.test(m[1]), `${f}: ${m[1]}`);
    }
  }
});

test("no request-time API and no data read in the new files", () => {
  for (const f of NEW_FILES) {
    const src = code(f);
    for (const re of [/\bfetch\(/, /\bheaders\(/, /\bcookies\(/, /\bconnection\(/, /\bdraftMode\(/, /\bsearchParams\b/, /no-store/, /unstable_cache/]) {
      assert.ok(!re.test(src), `${f}: ${re}`);
    }
  }
});

test("How to read this: the Bubbles lines, no dashes, no cadence", () => {
  assert.equal(
    bubbleHow("mkt"),
    "the Top mover, the Gainers and Losers, then the largest perps by the size switch's volume or open interest, 100 in all (45 on tablets, 30 on phones); size by the 24H move, a bigger move never a smaller bubble; small moves are scaled up so the field stays full and most bubbles stay readable; a floor, and only the largest ever at the cap; rim in the tiles' colour; perps without a 24H reading are left out; drag or fling them, they float back",
  );
  assert.equal(
    bubbleHow("sn", "1D"),
    "the Top mover, the Gainers and Losers, then the largest subnets by market cap, 100 in all (45 on tablets, 30 on phones); size by the 1D move, a bigger move never a smaller bubble; small moves are scaled up so the field stays full and most bubbles stay readable; a floor, and only the largest ever at the cap; rim in the tiles' colour; subnets without a 1D reading are left out; drag or fling them, they float back; a tap opens one",
  );
  assert.equal(BUBBLE_AD_HOW, "the BTCC bubble is an ad, not a perp: no number, tile or table counts it");
  const CADENCE = [
    /\b(?:10|ten)[\s-]*min(?:ute)?s?\b/i,
    /\bevery\s+(?:\d+\s+|few\s+|couple\s+(?:of\s+)?|other\s+|several\s+)?min(?:ute)?s?\b/i,
    /\b(?:each|once a|per|about a|roughly a|around a)\s+minute\b/i,
    /\b\d+[\s-]*min(?:ute)?s?\s+(?:[a-z]+\s+)?(?:snapshot|read|refresh|update|re-save)s?\b/i,
    /\b600\s*s(?:ec(?:ond)?s?)?\b/i,
  ];
  for (const s of [bubbleHow("mkt"), bubbleHow("sn", "1H"), bubbleHow("sn", "1W"), BUBBLE_AD_HOW, BTCC_AD.label, ...BTCC_AD.lines]) {
    assert.ok(!/[–—]/.test(s), s);
    assert.ok(!CADENCE.some((re) => re.test(s)), s);
    assert.ok(!/locked in|forever|for life|lifetime|coming soon|\bn\/a\b/i.test(s), s);
  }
  // the panel's labels: the size switch's phone labels, the field's caption
  const hm = read(`${C}Heatmap.tsx`);
  assert.ok(hm.includes('caption: "24H change, size by move",'));
  // the subnet field's unit line: size, not area (the size rule squeezes the moves, area is not proportional to them)
  assert.ok(hm.includes('<p className="c-unit">{`Size: ${win.label} move`}</p>'));
  assert.ok(!/area by move|Area: \$\{win\.label\} move/.test(hm));
  assert.ok(hm.includes('<Seg label={view === "bubbles" ? "Bubbles: largest by" : "Tile size"} options={MARKET_SIZES} value={by} onChange={setBy} />'));
});

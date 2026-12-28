// The Bubbles view on desktop (Jesus, Dec 16, 2026: "on pc when I go to bubbles it should expand a bit and include more
// coins, maybe the top 100 and for subnets it's quite empty there lots of empty space"): the taller desktop field, 100
// bubbles, and the size rule that fills it (lib/hub/charts/bubbles.ts sizeRule). On the hub page's own tiles of Dec 16,
// 2026 (tests/fixtures/hub/bubble-live-2026-12-16.json.gz: the local server's build of main at 16:04 UTC and its
// regeneration at 16:14, the crypto heatmap by 24H volume and by open interest, the subnet heatmap over 1H, 1D and 1W,
// with the panels' movers) and on synthetic outliers: every field reaches its fill in the first packing, a bigger move is
// never a smaller bubble, the largest stays the largest, nothing overlaps, a still field does not creep, and a live price
// does not make the field jump. Then the page's side: the stored view's mark before the first paint, the reserved
// height, the How to read this line.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import vm from "node:vm";
import { heatHeights } from "../lib/hub/charts/heatmap.ts";
import { BUBBLE_DESK_H, BUBBLE_TIERS, HEAT_VIEW_KEYS, bubbleHeight, bubbleHow, bubbleTier, heatViewScript, parseHeatView } from "../lib/hub/charts/bubbleView.ts";
import {
  AREA_RULE,
  CAP_LEAD,
  FLOOR_SHARE,
  K_HOLD,
  RULE_HOLD,
  SIZE_P,
  bubbleRadius,
  bubbleSet,
  capScale,
  fillTarget,
  isSettled,
  keepRule,
  keepScale,
  makeBody,
  moveWeight,
  rng,
  ruleWeight,
  seedPack,
  shownMove,
  sizeRule,
  solveScale,
  step,
  worstOverlap,
} from "../lib/hub/charts/bubbles.ts";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const HUB = "app/(swarm)/swarm/hub/";
const C = `${HUB}_components/charts/`;

const LIVE = JSON.parse(gunzipSync(readFileSync(new URL("./fixtures/hub/bubble-live-2026-12-16.json.gz", import.meta.url))).toString("utf8")).reads.flatMap((r) =>
  r.cases.map((c) => ({
    name: `${r.at} ${c.kind} ${c.win}`,
    tiles: c.tiles.map(([key, size, change, text]) => ({ key, label: key, size, change, ...(text ? { text } : {}) })),
    must: c.must,
    mkt: c.kind === "mkt",
  })),
);
/** The plot widths at the windows measured (1920, 1576, 1440 and 1280 by 800, 440 wide phone), the tiers' edges. */
const PLOTS = [1518, 1174, 1038, 880, 878, 760, 600, 374];

/** BubbleField's path at a plot width: the tier, the set, the rule, the weights, the engine's scale and radii. */
function field(c, W, held = null) {
  const tier = bubbleTier(W);
  const H = tier.h;
  const set = bubbleSet(c.tiles, tier.n, c.must || []);
  const adArea = c.mkt ? Math.PI * tier.adR ** 2 : 0;
  const moves = set.map((t) => (t.text ? 0 : shownMove(t.change)));
  const rule = sizeRule(moves, tier, W, H, adArea, held);
  const ws = set.map((t) => (t.text ? 0 : ruleWeight(t.change, rule)));
  const k = solveScale(ws, tier, W, H, adArea);
  const rs = ws.map((w) => bubbleRadius(w, k, tier));
  const fill = (rs.reduce((s, r) => s + Math.PI * r * r, 0) + adArea) / (W * H);
  return { tier, W, H, set, moves, rule, ws, k, rs, adArea, fill };
}

/** The size rule's promises on one field. */
function promises(f, id) {
  const { tier, moves, rs, rule } = f;
  // the fill: the tier's share of the field (the ad's circle included), in the first packing's radii
  assert.ok(f.fill >= tier.fill * 0.999, `${id}: fill ${f.fill.toFixed(3)} under ${tier.fill}`);
  // the rule: a power on the 0.01 grid in SIZE_P, or the most squeezed power with a rising floor
  assert.ok(rule.p >= SIZE_P[0] - 1e-12 && rule.p <= SIZE_P[1] + 1e-12, `${id}: p ${rule.p}`);
  assert.ok(Math.abs(rule.p * 100 - Math.round(rule.p * 100)) < 1e-9, `${id}: p ${rule.p} off the grid`);
  if (rule.floor > 0) assert.equal(rule.p, SIZE_P[0], `${id}: a rising floor only at the most squeezed power`);
  const atFloor = (r) => r <= tier.rMin + 1e-6;
  const atCap = (r) => r >= tier.rMax - 1e-6;
  // a bigger move is never a smaller bubble; equal radii for unequal moves only at the floor or the cap
  const idx = moves.map((m, i) => i).sort((a, b) => moves[a] - moves[b]);
  for (let j = 1; j < idx.length; j++) {
    const [a, b] = [idx[j - 1], idx[j]];
    assert.ok(rs[b] >= rs[a] - 1e-9, `${id}: ${moves[b]}% drawn smaller than ${moves[a]}%`);
    if (moves[b] > moves[a] && Math.abs(rs[b] - rs[a]) < 1e-9) assert.ok(atFloor(rs[a]) || atCap(rs[a]) || rs[a] === bubbleRadius(rule.floor, f.k, tier), `${id}: ${moves[a]}% and ${moves[b]}% tie at ${rs[a]}`);
  }
  // the largest move stays visibly the largest: at most one at the cap, CAP_LEAD times the next
  const desc = [...rs].sort((a, b) => b - a);
  assert.ok(desc.filter(atCap).length <= 1, `${id}: ${desc.slice(0, 3).map((r) => r.toFixed(1))} at the cap`);
  if (atCap(desc[0]) && desc.length > 1) assert.ok(desc[0] >= CAP_LEAD * desc[1] - 1e-6, `${id}: capped ${desc[0]} vs ${desc[1]}`);
  const top = moves.indexOf(Math.max(...moves));
  assert.equal(rs[top], desc[0], `${id}: the largest move is not the largest bubble`);
  // at most FLOOR_SHARE at the floor, or, when no power that fills keeps that share (most moves 0.0%), as few as any
  // power that fills leaves there
  if (rule.floor === 0) {
    const floored = rs.filter(atFloor).length;
    const share = Math.floor(FLOOR_SHARE * rs.length);
    if (floored > share) assert.equal(floored, fewestFloored(f), `${id}: ${floored} of ${rs.length} at the floor`);
  }
}

/** The fewest bubbles at the floor any power on the grid leaves while it fills the field (Infinity if none fills). */
function fewestFloored(f) {
  const { tier, moves, H } = f;
  const W = f.W;
  let fewest = Infinity;
  for (let i = Math.round(SIZE_P[1] * 100); i >= Math.round(SIZE_P[0] * 100); i--) {
    const ws = moves.map((m) => (m > 0 ? m ** (i / 100) : 0));
    const k = solveScale(ws, tier, W, H, f.adArea);
    const rs = ws.map((w) => bubbleRadius(w, k, tier));
    const area = rs.reduce((s, r) => s + Math.PI * r * r, 0);
    if (area < (tier.fill * W * H - f.adArea) * 0.999) continue;
    fewest = Math.min(fewest, rs.filter((r) => r <= tier.rMin + 1e-6).length);
  }
  return fewest;
}

function firstPacking(f, c, W) {
  const keys = f.set.map((t) => t.key);
  const radii = c.mkt ? [...f.rs, f.tier.adR] : f.rs;
  const all = c.mkt ? [...keys, "ad"] : keys;
  const t0 = performance.now();
  const pos = seedPack(radii, all, W, f.H, c.mkt ? "mkt" : "sn");
  const ms = performance.now() - t0;
  const bodies = pos.map((p, i) => makeBody(all[i], p.x, p.y, radii[i], all[i] === "ad"));
  return { bodies, ms };
}

test("desktop: 100 bubbles in a field taller than the tiles; tablets 45, phones 30 at the tiles' height", () => {
  for (const c of LIVE) {
    for (const W of PLOTS) {
      const f = field(c, W);
      const n = W >= 880 ? 100 : W >= 600 ? 45 : 30;
      assert.equal(f.set.length, n, `${c.name} @${W}`);
      assert.equal(f.H, W >= 880 ? Math.min(640, Math.max(560, Math.round(W / 2))) : heatHeights(W).tiles, `${c.name} @${W}`);
    }
  }
  // the windows measured: 1920 by 1080 (plot 1518), 1576 by 900 (1174), 1440 by 900 (1038); 1280 by 800 (878) is a tablet
  assert.deepEqual([1518, 1174, 1038, 878].map(bubbleHeight), [640, 587, 560, 384]);
  assert.equal(BUBBLE_TIERS[0].n, 100);
});

test("live data: every heatmap, window and tier reaches its fill in the first packing, the size rule's promises kept", () => {
  for (const c of LIVE) {
    for (const W of PLOTS) promises(field(c, W), `${c.name} @${W}`);
  }
});

test("the cause, and the fix, on Jesus's field: the subnet 1D move with SN66 at +101.2% and SN14 at -49.5%", () => {
  const c = LIVE.find((x) => x.name === "16:14 sn 1d");
  // main: 60 by area by the move in the tiles' 1,518 by 384, the scale held by the cap (rMax / (1.2 x sqrt 49.5))
  const tier = { ...bubbleTier(878), n: 60 };
  const set = bubbleSet(c.tiles, 60, c.must);
  const ws = set.map((t) => (t.text ? 0 : moveWeight(t.change)));
  const k = solveScale(ws, tier, 1518, 384, 0);
  assert.ok(Math.abs(k - capScale(ws, tier)) < 1e-9, "main's scale was the cap's");
  const fill = ws.reduce((s, w) => s + Math.PI * bubbleRadius(w, k, tier) ** 2, 0) / (1518 * 384);
  assert.ok(fill < 0.27, `main filled ${fill}`);
  assert.ok(ws.filter((w) => bubbleRadius(w, k, tier) <= 20 + 1e-6).length >= 40);
  // now: 100 in 1,518 by 640, the moves squeezed (p under 0.5) until the field fills, a third at the floor
  const f = field(c, 1518);
  assert.ok(f.rule.p < 0.5 && f.rule.floor === 0, JSON.stringify(f.rule));
  assert.ok(f.fill >= 0.599);
  assert.ok(f.rs.filter((r) => r <= 20 + 1e-6).length <= 40);
  // a field that already fills with area by the move keeps it: the crypto heatmap by 24H volume and by open interest
  for (const x of LIVE.filter((y) => y.mkt)) for (const W of PLOTS) assert.equal(field(x, W).rule.p, 0.5, `${x.name} @${W}`);
});

test("live data: the first packing has no overlap, a still field with reduced motion does not creep, quick", () => {
  for (const c of LIVE) {
    for (const W of [1518, 1174, 1038, 880, 760, 374]) {
      const id = `${c.name} @${W}`;
      const f = field(c, W);
      const { bodies, ms } = firstPacking(f, c, W);
      assert.ok(ms < 250, `${id}: ${ms.toFixed(0)} ms`);
      assert.ok(worstOverlap(bodies) <= 0.5, `${id}: overlap ${worstOverlap(bodies)}`);
      for (const b of bodies) assert.ok(b.x >= b.r - 1e-6 && b.x <= W - b.r + 1e-6 && b.y >= b.r - 1e-6 && b.y <= f.H - b.r + 1e-6, `${id}: ${b.key} outside`);
      const w = { W, H: f.H, t: 0, bodies, reduced: true };
      for (let i = 0; i < 120; i++) step(w);
      assert.ok(isSettled(w), `${id}: not still after a second`);
      const mid = bodies.map((b) => [b.x, b.y]);
      for (let i = 0; i < 600; i++) step(w);
      const creep = Math.max(...bodies.map((b, i) => Math.hypot(b.x - mid[i][0], b.y - mid[i][1])));
      assert.ok(creep < 1, `${id}: crept ${creep.toFixed(2)} px`);
    }
  }
});

/** Synthetic moves (fractions) as subnet tiles, the largest size first. */
const synth = (changes) => ({ name: "synthetic", tiles: changes.map((ch, i) => ({ key: `s${i}`, label: `S${i}`, size: 1000 - i, change: ch })), must: [], mkt: false });

test("synthetic outliers: the floor rises when squeezing cannot fill; one outlier, equal moves, no moves, mostly 0.0%", () => {
  const g = rng(42);
  const small = (n) => Array.from({ length: n }, () => (0.005 + 0.01 * g()) * (g() < 0.5 ? -1 : 1));
  // +500% and +400% over moves of about 1%: even p 0.25 leaves the field empty, so the floor rises
  for (const W of [1518, 1038, 880, 760, 374]) {
    const c = synth([5, 4, ...small(140)]);
    const f = field(c, W);
    assert.equal(f.rule.p, SIZE_P[0], `@${W}`);
    assert.ok(f.rule.floor > 0, `@${W}: no rising floor`);
    promises(f, `two outliers @${W}`);
    const { bodies } = firstPacking(f, c, W);
    assert.ok(worstOverlap(bodies) <= 0.5, `two outliers @${W}: overlap ${worstOverlap(bodies)}`);
  }
  // one outlier: it alone at the cap, the rest fill
  for (const W of [1518, 880, 374]) promises(field(synth([9, ...small(140)]), W), `one outlier @${W}`);
  // equal moves: equal bubbles, area by the move
  for (const W of [1518, 760]) {
    const f = field(synth(Array.from({ length: 140 }, (_, i) => (i % 2 ? 0.02 : -0.02))), W);
    assert.equal(f.rule.p, 0.5);
    assert.ok(f.rs.every((r) => Math.abs(r - f.rs[0]) < 1e-9));
    promises(f, `equal moves @${W}`);
  }
  // no moves at all (new subnets, flat): area by the move, every bubble at the floor
  assert.deepEqual(sizeRule([0, 0, 0], bubbleTier(1518), 1518, 640), AREA_RULE);
  // most moves 0.0%: they stay at the floor whatever p, so the largest power with as few at the floor as any, monotone
  const f = field(synth([0.08, -0.05, 0.03, ...Array.from({ length: 80 }, () => 0.0001), ...small(20)]), 1518);
  assert.equal(f.rs.filter((r) => r <= 20 + 1e-6).length, fewestFloored(f));
  promises(f, "mostly flat");
  // pure: the same moves give the same rule
  const c = synth([5, 4, ...small(140)]);
  assert.deepEqual(field(c, 1038).rule, field(c, 1038).rule);
});

test("the 0.0% moves: past half of the field, the rule keeps the power it had just under half (no fall to 0.25)", () => {
  // Dec 16, 2026 review: over 1H about 45 of 100 subnets read 0.0%, and once they passed half no power kept the floor
  // share, so the rule fell to p 0.25 although area by the move filled (the leader 2.6 times the smallest mover's radius,
  // not 5.9). The 16:14 1D read with its smallest movers set to 0.0%, 45% to 60% of the field
  const c = LIVE.find((x) => x.name === "16:14 sn 1d");
  for (const W of [1518, 1038, 880]) {
    const tier = bubbleTier(W);
    const set = bubbleSet(c.tiles, tier.n, c.must);
    const base = set.map((t) => (t.text ? 0 : shownMove(t.change)));
    const order = base.map((m, i) => [m, i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const at = (z) => {
      const moves = [...base];
      for (let j = 0; j < Math.round(z * moves.length); j++) moves[order[j]] = 0;
      return { moves, rule: sizeRule(moves, tier, W, tier.h) };
    };
    const ref = at(0.49).rule;
    let prev = ref.p;
    for (const z of [0.5, 0.51, 0.52, 0.53, 0.54, 0.55, 0.6]) {
      const { moves, rule } = at(z);
      assert.equal(rule.floor, 0, `@${W} ${z}`);
      assert.ok(Math.abs(rule.p - ref.p) <= 0.05, `@${W} ${z} zeros: p ${rule.p} against ${ref.p} at 0.49`);
      assert.ok(Math.abs(rule.p - prev) <= 0.03, `@${W} ${z} zeros: p ${rule.p} after ${prev}`);
      prev = rule.p;
      // where area by the move fills with no mover at the floor (the 0.0% ones only), it is kept
      const ws = moves.map((m) => (m > 0 ? Math.sqrt(m) : 0));
      const k = solveScale(ws, tier, W, tier.h, 0);
      const rs = ws.map((w) => bubbleRadius(w, k, tier));
      const fills = rs.reduce((s, r) => s + Math.PI * r * r, 0) >= fillTarget(tier, W, tier.h) * 0.999;
      if (fills && rs.filter((r) => r <= 20 + 1e-6).length === moves.filter((m) => !(m > 0)).length) assert.equal(rule.p, 0.5, `@${W} ${z}`);
      promises({ ...field(c, W), moves, rule, ...radiiOf(moves, rule, tier, W) }, `@${W} ${z} zeros`);
    }
  }
});

/** The radii and fill of shown moves under a rule (BubbleField's weights, the engine's scale). */
function radiiOf(moves, rule, tier, W) {
  const ws = moves.map((m) => (m > 0 ? Math.max(m ** rule.p, rule.floor) : 0));
  const k = solveScale(ws, tier, W, tier.h, 0);
  const rs = ws.map((w) => bubbleRadius(w, k, tier));
  return { ws, k, rs, fill: rs.reduce((s, r) => s + Math.PI * r * r, 0) / (W * tier.h) };
}

test("a field the bubbles cannot fill (a handful in a wide field): no rising floor, the moves keep their order in size", () => {
  // Dec 16, 2026 review: five moves at 1,518 px drew the leader and four equal bubbles (the floor raised to the second
  // largest weight) for no fill gained
  for (const W of [1518, 1038]) {
    for (const ch of [[0.08, -0.05, 0.02, 0.01, -0.003], [0.3, 0.1], [0.04, 0.03, -0.02, 0.01, 0.005, 0.002]]) {
      const c = synth(ch);
      const f = field(c, W);
      assert.deepEqual(f.rule, { p: SIZE_P[0], floor: 0 }, `${ch} @${W}`);
      assert.ok(f.fill < f.tier.fill, `${ch} @${W}: it fills`);
      const rs = [...f.rs].sort((a, b) => b - a);
      for (let i = 1; i < rs.length; i++) assert.ok(rs[i] < rs[i - 1] - 0.5 || rs[i] <= 20 + 1e-6, `${ch} @${W}: ${rs.map((r) => r.toFixed(1))}`);
    }
  }
});

test("a live price: the field keeps its rule while it nearly fills, so it re-scales about as often as with area by the move", () => {
  const tier = bubbleTier(1518);
  const moves = field(LIVE.find((x) => x.name === "16:14 sn 1d"), 1518).moves;
  const fresh = sizeRule(moves, tier, 1518, 640);
  assert.ok(fresh.p < 0.5);
  assert.equal(sizeRule(moves, tier, 1518, 640, 0, fresh), fresh, "the held object itself when kept");
  assert.equal(keepRule(fresh, { ...fresh }, moves, tier, 1518, 640), true);
  // a held rule far below a fresh one that needs much less squeezing gives way
  assert.equal(keepRule({ p: fresh.p - RULE_HOLD.p - 0.02, floor: 0 }, fresh, moves, tier, 1518, 640), false);
  // area by the move held while the outliers make it leave the field empty gives way
  assert.equal(keepRule(AREA_RULE, fresh, moves, tier, 1518, 640), false);
  // the live reads with every move nudged by 0.1 of a point a tick (a seeded walk): with the hold, p seldom moves and the
  // engine's keepScale re-scales the field about as often as with area by the move
  const g = rng(7);
  const gauss = () => {
    let u = 0;
    let v = 0;
    while (!u) u = g();
    while (!v) v = g();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  // The engine's own decision (bubbleDraw.ts setItems): a new scale when the key BubbleField hands it changes (the key
  // names the rule) or keepScale lets go; else the held scale. A rule change counts as a re-scale
  const runs = { rule: { ticks: 0, rescale: 0, dp: 0 }, area: { ticks: 0, rescale: 0, dp: 0 } };
  for (const c of LIVE) {
    for (const W of [1518, 1038, 760, 374]) {
      const t = bubbleTier(W);
      const adArea = c.mkt ? Math.PI * t.adR ** 2 : 0;
      for (const mode of ["rule", "area"]) {
        let set = bubbleSet(c.tiles, t.n, c.must).map((x) => ({ ...x }));
        let heldK = null;
        let heldKey = null;
        let heldRule = null;
        for (let i = 0; i < 30; i++) {
          if (i) set = set.map((x) => (typeof x.change === "number" ? { ...x, change: x.change + 0.001 * gauss() } : x));
          const rule = mode === "rule" ? sizeRule(set.map((x) => (x.text ? 0 : shownMove(x.change))), t, W, t.h, adArea, heldRule) : AREA_RULE;
          const key = sizeKeyOf(`${c.mkt ? "mkt" : "sn"}|x`, rule);
          const ws = set.map((x) => (x.text ? 0 : ruleWeight(x.change, rule)));
          const k = solveScale(ws, t, W, t.h, adArea);
          const r = runs[mode];
          let scaled = true;
          if (heldK !== null) {
            r.ticks++;
            if (rule !== heldRule) r.dp++;
            scaled = key !== heldKey || !keepScale(heldK, k, ws, t);
            if (scaled) r.rescale++;
            // a held scale only ever serves the weights it was solved for: the same rule
            else assert.equal(rule, heldRule);
          }
          if (scaled) heldK = k;
          heldKey = key;
          heldRule = rule;
        }
      }
    }
  }
  assert.deepEqual(K_HOLD, [0.9, 1.08]);
  assert.ok(runs.rule.dp <= 0.02 * runs.rule.ticks, `p moved in ${runs.rule.dp} of ${runs.rule.ticks} ticks`);
  assert.ok(runs.rule.rescale <= runs.area.rescale + 0.01 * runs.rule.ticks, `re-scaled ${runs.rule.rescale} vs ${runs.area.rescale} of ${runs.rule.ticks}`);
});

/** BubbleField's key for the engine's scale: the heatmap's own key (window, size switch), then the rule. */
const sizeKeyOf = (scaleKey, rule) => `${scaleKey}|${rule.p}|${rule.floor}`;

test("a new rule or width reaches the engine under a new key, so its scale is solved for the new weights", () => {
  // Dec 16, 2026 review: the key was the heatmap's alone ("sn|1h"), so a rule that changed with a live price or a
  // resize could keep a scale solved for the old rule's weights (a bubble grew 1.66 times in one tick; after a resize the
  // field filled 0.54 to 0.69 of itself, not 0.6). The page's side: BubbleField hands the engine the rule in its key,
  // and the engine re-solves on a new key
  const bf = read(`${C}BubbleField.tsx`);
  assert.ok(bf.includes("const sizeKey = `${scaleKey}|${rule.p}|${rule.floor}`;"));
  assert.ok(bf.includes("engine.current.setItems(items, steps, sizeKey);"));
  assert.ok(!bf.includes("setItems(items, steps, scaleKey)"));
  assert.ok(/const scaled = held === null \|\| sk !== scaleKey \|\|/.test(read(`${C}bubbleDraw.ts`)));
  // a resize: the engine's setSize solves the scale for the items it holds (the old width's rule) at the new size, then
  // setItems hands it the new rule's items under its key. Every field ends at its fill
  for (const c of LIVE) {
    for (const [W0, W1] of [[1518, 1174], [1174, 1518], [1174, 1038], [1038, 1174], [1038, 888], [888, 1038], [1038, 964], [1518, 1038]]) {
      const t0 = bubbleTier(W0);
      const t1 = bubbleTier(W1);
      const ad0 = c.mkt ? Math.PI * t0.adR ** 2 : 0;
      const ad1 = c.mkt ? Math.PI * t1.adR ** 2 : 0;
      const set = bubbleSet(c.tiles, t1.n, c.must);
      const moves = set.map((x) => (x.text ? 0 : shownMove(x.change)));
      const r0 = sizeRule(moves, t0, W0, t0.h, ad0);
      const r1 = sizeRule(moves, t1, W1, t1.h, ad1);
      const wOld = set.map((x) => (x.text ? 0 : ruleWeight(x.change, r0)));
      const wNew = set.map((x) => (x.text ? 0 : ruleWeight(x.change, r1)));
      const held = solveScale(wOld, t1, W1, t1.h, ad1);
      const solved = solveScale(wNew, t1, W1, t1.h, ad1);
      const scaled = sizeKeyOf("k", r0) !== sizeKeyOf("k", r1) || !keepScale(held, solved, wNew, t1);
      const k = scaled ? solved : held;
      const fill = (wNew.reduce((s, w) => s + Math.PI * bubbleRadius(w, k, t1) ** 2, 0) + ad1) / (W1 * t1.h);
      assert.ok(Math.abs(fill - t1.fill) < 0.002, `${c.name} ${W0} to ${W1}: rule ${r0.p} to ${r1.p}, fill ${fill.toFixed(3)}`);
    }
  }
});

test("How to read this: 100 on desktop, the size rule told as it is", () => {
  for (const s of [bubbleHow("mkt"), bubbleHow("sn", "1D")]) {
    assert.ok(s.includes("100 in all (45 on tablets, 30 on phones)"), s);
    assert.ok(s.includes("a bigger move never a smaller bubble; small moves are scaled up so the field stays full and most bubbles stay readable"), s);
    assert.ok(s.includes("a floor, and only the largest ever at the cap"), s);
    assert.ok(!/area by the size/.test(s), "area is not proportional to the move any more");
  }
});

/** Runs the page's inline script against a fake storage and <html>. */
function runScript(store, throws = false) {
  const attrs = new Map();
  const calls = [];
  const ctx = {
    localStorage: {
      getItem: (k) => {
        if (throws) throw new Error("blocked");
        return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
      },
    },
    document: {
      documentElement: {
        setAttribute: (k, v) => {
          calls.push(k);
          attrs.set(k, v);
        },
      },
    },
  };
  vm.runInNewContext(heatViewScript(), ctx);
  return { hv: attrs.get("data-hv") ?? null, calls };
}

test("the view each heatmap opens on marks <html> before the first paint, and the CSS holds the desktop field's height", () => {
  const { mkt, sn } = HEAT_VIEW_KEYS;
  assert.equal(runScript({ [mkt]: "bubbles", [sn]: "bubbles" }).hv, "mkt sn");
  assert.equal(runScript({ [sn]: "bubbles", [mkt]: "tiles" }).hv, "sn");
  assert.equal(runScript({ [mkt]: "bubbles" }).hv, "mkt");
  // nothing stored, an old value or a blocked storage: each heatmap's default, the crypto one Bubbles (Dec 21, 2026)
  assert.equal(runScript({}).hv, "mkt");
  assert.equal(runScript({ [mkt]: "Bubbles", [sn]: "x" }).hv, "mkt");
  assert.equal(runScript({}, true).hv, "mkt", "a blocked storage reads as no choice and throws nothing");
  const tiles = runScript({ [mkt]: "tiles" });
  assert.equal(tiles.hv, null, "a stored Tiles is kept");
  assert.deepEqual(tiles.calls, [], "nothing written while both show Tiles");
  // the script and the store read a stored value the same way
  for (const m of [undefined, "tiles", "bubbles", "x", ""])
    for (const s of [undefined, "tiles", "bubbles", "x", ""]) {
      const want = [["mkt", m], ["sn", s]].filter(([k, v]) => parseHeatView(v ?? null, k) === "bubbles").map(([k]) => k).join(" ");
      assert.equal(runScript({ ...(m === undefined ? {} : { [mkt]: m }), ...(s === undefined ? {} : { [sn]: s }) }).hv ?? "", want, `${m} ${s}`);
    }
  assert.ok(runScript({ [mkt]: "bubbles" }).calls.every((k) => k === "data-hv"), "it writes nothing but data-hv");
  assert.ok(!/[\u2013\u2014]/.test(heatViewScript()));
  // in the page before the panels (an inline script runs before what follows it is parsed and painted)
  const page = read(`${HUB}HubPage.tsx`);
  const at = page.indexOf("<script dangerouslySetInnerHTML={{ __html: heatViewScript() + partsScript() }} />");
  assert.ok(at > 0 && at < page.indexOf('<div className="hub" id="top">'));
  // the switch keeps the mark in step (and a failed Bubbles chunk drops it)
  const store = read(`${HUB}_components/viewStore.ts`);
  assert.equal(store.match(/markViews\(\);/g)?.length, 3, "setHeatView, dropHeatView and the storage event");
  assert.ok(store.includes('root.setAttribute("data-hv", on.join(" "))') && store.includes('root.removeAttribute("data-hv")'));
  // only on a figure whose field will mount (a tile with a reading, as asBubbles needs): no empty reserved box (Dec 17,
  // 2026 review)
  const hm = read(`${C}Heatmap.tsx`);
  assert.ok(hm.includes('<div className="hm-fig" ref={ref} onClick={onClick} onKeyDown={onKeyDown} data-hk={bubbles && fieldable ? bubbles.kind : undefined}>'));
  assert.ok(hm.includes("const fieldable = !!bubbles && bubbles.tiles.some(bubbleable);"));
  // (and not while the field's data is on its way: the crypto Bubbles' CoinGecko coins, Dec 17, 2026)
  assert.ok(hm.includes('const asBubbles = figView === "bubbles" && width !== null && fieldable && !bubblesWait;'));
  assert.equal(hm.match(/bubblesWait=\{/g)?.length, 1, "only the crypto heatmap waits");
  // the reservation: bubbleHeight's clamp in the plot's container (40 px wider than the plot), plus the legend
  const css = read(`${HUB}charts-heatmap.css`);
  const [lo, hi] = BUBBLE_DESK_H;
  const legend = heatHeights(1000).legend;
  // from half a pixel under the tier's edge: the field's tier reads the plot's clientWidth, rounded (an 879.5 px plot is
  // 880, a desktop's), so a container of 919.5 px reserves as the field will be (Dec 17, 2026 review: a 176 px shift)
  assert.equal(bubbleTier(Math.round(879.5)).n, BUBBLE_TIERS[0].n);
  assert.equal(bubbleTier(Math.round(879.4)).n, BUBBLE_TIERS[1].n);
  assert.ok(
    css.includes(
      `@container (min-width: ${BUBBLE_TIERS[0].from + 40 - 0.5}px) {\n  html[data-hv~="mkt"] .hm .hm-fig[data-hk="mkt"], html[data-hv~="sn"] .hm .hm-fig[data-hk="sn"] { min-height: calc(clamp(${lo}px, 50cqw - 20px, ${hi}px) + ${legend}px); }\n}`,
    ),
  );
  for (const plot of [880, 1038, 1174, 1518, 1880]) {
    const cqw = (plot + 40) / 100;
    const reserved = Math.min(hi, Math.max(lo, 50 * cqw - 20)) + legend;
    assert.ok(Math.abs(reserved - (bubbleHeight(plot) + legend)) <= 0.5, `${plot}: ${reserved} vs ${bubbleHeight(plot) + legend}`);
  }
  // the field takes the tier's height, its legend under it
  const bf = read(`${C}BubbleField.tsx`);
  for (const s of ["const th = tier.h;", "engine.current.setSize(W, th);", "style={{ aspectRatio: `${W} / ${th}` }}", "weight: t.text ? 0 : ruleWeight(t.change, rule),"]) assert.ok(bf.includes(s), s);
});

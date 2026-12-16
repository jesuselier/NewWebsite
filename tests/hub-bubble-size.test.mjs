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
import { BUBBLE_DESK_H, BUBBLE_TIERS, HEAT_VIEW_KEYS, bubbleHeight, bubbleHow, bubbleTier, heatViewScript } from "../lib/hub/charts/bubbleView.ts";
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
  return { tier, H, set, moves, rule, ws, k, rs, adArea, fill };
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
  // at most FLOOR_SHARE at the floor, unless even the most squeezed power leaves more there
  if (rule.p > SIZE_P[0]) assert.ok(rs.filter(atFloor).length <= Math.floor(FLOOR_SHARE * rs.length), `${id}: ${rs.filter(atFloor).length} of ${rs.length} at the floor`);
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
  // most moves 0.0%: they stay at the floor whatever p, so the most squeezed power, still monotone
  const f = field(synth([0.08, -0.05, 0.03, ...Array.from({ length: 80 }, () => 0.0001), ...small(20)]), 1518);
  assert.equal(f.rule.p, SIZE_P[0]);
  promises(f, "mostly flat");
  // pure: the same moves give the same rule
  const c = synth([5, 4, ...small(140)]);
  assert.deepEqual(field(c, 1038).rule, field(c, 1038).rule);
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
  const runs = { rule: { ticks: 0, rescale: 0, dp: 0 }, area: { ticks: 0, rescale: 0, dp: 0 } };
  for (const c of LIVE) {
    for (const W of [1518, 1038, 760, 374]) {
      const t = bubbleTier(W);
      const adArea = c.mkt ? Math.PI * t.adR ** 2 : 0;
      for (const mode of ["rule", "area"]) {
        let set = bubbleSet(c.tiles, t.n, c.must).map((x) => ({ ...x }));
        let heldK = null;
        let heldRule = null;
        for (let i = 0; i < 30; i++) {
          if (i) set = set.map((x) => (typeof x.change === "number" ? { ...x, change: x.change + 0.001 * gauss() } : x));
          const rule = mode === "rule" ? sizeRule(set.map((x) => (x.text ? 0 : shownMove(x.change))), t, W, t.h, adArea, heldRule) : AREA_RULE;
          const ws = set.map((x) => (x.text ? 0 : ruleWeight(x.change, rule)));
          const k = solveScale(ws, t, W, t.h, adArea);
          const r = runs[mode];
          if (heldK !== null) {
            r.ticks++;
            if (rule !== heldRule) r.dp++;
            if (keepScale(heldK, k, ws, t)) continue;
            r.rescale++;
          }
          heldK = k;
          heldRule = rule;
        }
      }
    }
  }
  assert.deepEqual(K_HOLD, [0.9, 1.08]);
  assert.ok(runs.rule.dp <= 0.02 * runs.rule.ticks, `p moved in ${runs.rule.dp} of ${runs.rule.ticks} ticks`);
  assert.ok(runs.rule.rescale <= runs.area.rescale + 0.01 * runs.rule.ticks, `re-scaled ${runs.rule.rescale} vs ${runs.area.rescale} of ${runs.rule.ticks}`);
});

test("How to read this: 100 on desktop, the size rule told as it is", () => {
  for (const s of [bubbleHow("mkt"), bubbleHow("sn", "1D")]) {
    assert.ok(s.includes("100 in all (45 on tablets, 30 on phones)"), s);
    assert.ok(s.includes("a bigger move never a smaller bubble; small moves are scaled up when a few large ones would leave the field empty, so it stays readable"), s);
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

test("the stored view marks <html> before the first paint, and the CSS holds the desktop field's height", () => {
  const { mkt, sn } = HEAT_VIEW_KEYS;
  assert.equal(runScript({ [mkt]: "bubbles", [sn]: "bubbles" }).hv, "mkt sn");
  assert.equal(runScript({ [sn]: "bubbles", [mkt]: "tiles" }).hv, "sn");
  assert.equal(runScript({ [mkt]: "bubbles" }).hv, "mkt");
  const none = runScript({ [mkt]: "Bubbles", [sn]: "x" });
  assert.equal(none.hv, null);
  assert.deepEqual(none.calls, [], "nothing written without a stored Bubbles");
  assert.equal(runScript({}, true).hv, null, "a blocked storage marks nothing and throws nothing");
  assert.ok(runScript({ [mkt]: "bubbles" }).calls.every((k) => k === "data-hv"), "it writes nothing but data-hv");
  assert.ok(!/[–—]/.test(heatViewScript()));
  // in the page before the panels (an inline script runs before what follows it is parsed and painted)
  const page = read(`${HUB}page.tsx`);
  const at = page.indexOf("<script dangerouslySetInnerHTML={{ __html: heatViewScript() }} />");
  assert.ok(at > 0 && at < page.indexOf('<div className="hub" id="top">'));
  // the switch keeps the mark in step (and a failed Bubbles chunk drops it)
  const store = read(`${HUB}_components/viewStore.ts`);
  assert.equal(store.match(/markViews\(\);/g)?.length, 3, "setHeatView, dropHeatView and the storage event");
  assert.ok(store.includes('root.setAttribute("data-hv", on.join(" "))') && store.includes('root.removeAttribute("data-hv")'));
  assert.ok(read(`${C}Heatmap.tsx`).includes('<div className="hm-fig" ref={ref} onClick={onClick} onKeyDown={onKeyDown} data-hk={bubbles ? bubbles.kind : undefined}>'));
  // the reservation: bubbleHeight's clamp in the plot's container (40 px wider than the plot), plus the legend
  const css = read(`${HUB}charts-heatmap.css`);
  const [lo, hi] = BUBBLE_DESK_H;
  const legend = heatHeights(1000).legend;
  assert.ok(
    css.includes(
      `@container (min-width: ${BUBBLE_TIERS[0].from + 40}px) {\n  html[data-hv~="mkt"] .hm .hm-fig[data-hk="mkt"], html[data-hv~="sn"] .hm .hm-fig[data-hk="sn"] { min-height: calc(clamp(${lo}px, 50cqw - 20px, ${hi}px) + ${legend}px); }\n}`,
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

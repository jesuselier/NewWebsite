// The Bubbles loop's timing and quality governor (lib/hub/charts/bubbleGovernor.ts, Dec 16, 2026: Jesus on an iPhone
// 17 Pro Max, "The bubbles are quite laggy on mobile"): the display interval, the frame's physics steps, the tiers, the
// draw cadence, and the governor's decisions on simulated devices. A fast phone (60 Hz Safari, 30 Hz Low Power Mode,
// 120 Hz ProMotion, stalls from the rest of the page) never loses quality; a slow one steps down resolution first, then
// the calm drift's cadence (never under about 30 draws a second), recovers, and does not oscillate. The review's cases
// (Dec 16, 2026): a short slowdown must not leave a phone at half rate, a 120 Hz screen is judged as a 60 Hz one, a
// slow phone leaves full resolution in its first frames, and a new field starts where the last one ran.
import test from "node:test";
import assert from "node:assert/strict";
import {
  frameInterval,
  stepPlan,
  govTiers,
  drawEvery,
  govStart,
  govQuiet,
  govFrame,
  upCost,
  overloadTier,
  learnedStart,
  pingCost,
  GESTURE_DUTY,
  OVERLOAD_SETTLE_MS,
  JUDGE_DRAWS,
  LEARN_DECAY_MS,
  MIN_DRAW_GAP_MS,
  FULL_DRAW_GAP_MS,
  MAX_FRAME_S,
  GOV_QUIET_MS,
  UP_WAIT_MS,
} from "../lib/hub/charts/bubbleGovernor.ts";
import { H_STEP } from "../lib/hub/charts/bubbles.ts";
import { readFileSync } from "node:fs";

const HZ60 = 1000 / 60;
const HZ30 = 1000 / 30;
const HZ120 = 1000 / 120;
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

test("frameInterval: the median rAF delta, snapped to 120, 60 or 30 Hz when close; stalls and zeros left out", () => {
  assert.equal(frameInterval([16, 17, 16, 17, 17, 16]), HZ60);
  assert.equal(frameInterval([8, 9, 8, 8, 9]), HZ120);
  assert.equal(frameInterval([33, 34, 33, 33]), HZ30);
  assert.equal(frameInterval([16, 400, 17, 0, 16, 1, 17]), HZ60, "a 400 ms stall and a 0 or 1 ms delta do not count");
  assert.equal(frameInterval([16, 17]), HZ60, "the fallback until there are 4");
  assert.equal(frameInterval([20, 20]), HZ60);
  assert.equal(frameInterval([20, 20, 20, 20]), 20, "a 50 Hz screen is its own");
  assert.equal(frameInterval([11, 11, 11, 11]), 11, "90 Hz");
  assert.equal(frameInterval([40, 42, 41, 50, 40]), HZ30, "a slow page's 40 ms frames are not a 25 Hz screen");
});

test("stepPlan: a delta near a whole number of frames is snapped; equal steps no longer than H_STEP; at most MAX_FRAME_S", () => {
  for (const d of [15, 16, 17, 18, 19]) {
    const p = stepPlan(d, HZ60);
    assert.ok(near(p.dt, 1 / 60) && p.n === 2 && near(p.h, 1 / 120), `${d} ms at 60 Hz: two steps of 1/120 s`);
  }
  for (const d of [32, 33, 34, 36]) {
    const p = stepPlan(d, HZ60);
    assert.ok(near(p.dt, 1 / 30) && p.n === 4, `${d} ms at 60 Hz: two frames, four steps`);
  }
  for (const d of [8, 9]) assert.equal(stepPlan(d, HZ120).n, 1, `${d} ms at 120 Hz: one step`);
  for (const d of [33, 34]) {
    const p = stepPlan(d, HZ30);
    assert.ok(near(p.dt, 1 / 30) && p.n === 4 && near(p.h, 1 / 120), `${d} ms at 30 Hz`);
  }
  const off = stepPlan(25, HZ60);
  assert.ok(near(off.dt, 0.025) && off.n === 3, "25 ms is between frames: kept as it is");
  const stall = stepPlan(5000, HZ60);
  assert.ok(near(stall.dt, MAX_FRAME_S) && stall.n === 8, "a long gap: at most 1/15 s");
  for (const d of [0, NaN, -5, Infinity]) {
    const p = stepPlan(d, HZ60);
    assert.ok(p.n >= 1 && p.h > 0 && p.h <= H_STEP + 1e-12 && p.dt <= MAX_FRAME_S, `${d}`);
  }
  assert.ok(near(stepPlan(0, HZ60).dt, 1 / 60), "the first frame moves one interval");
  for (let d = 1; d < 400; d += 0.7) {
    const p = stepPlan(d, HZ60);
    assert.ok(p.h <= H_STEP + 1e-12 && near(p.n * p.h, p.dt, 1e-12));
  }
});

test("govTiers: the screen's own resolution (at most 3) first, then 2, then half rate for a calm field, then 1.5 and 1", () => {
  assert.deepEqual(govTiers(3), [
    { dpr: 3, half: false },
    { dpr: 2, half: false },
    { dpr: 2, half: true },
    { dpr: 1.5, half: true },
    { dpr: 1, half: true },
  ]);
  assert.deepEqual(govTiers(2.625).map((t) => t.dpr), [2.625, 2, 2, 1.5, 1]);
  assert.deepEqual(govTiers(2), [
    { dpr: 2, half: false },
    { dpr: 2, half: true },
    { dpr: 1.5, half: true },
    { dpr: 1, half: true },
  ]);
  assert.deepEqual(govTiers(1), [
    { dpr: 1, half: false },
    { dpr: 1, half: true },
  ]);
  assert.equal(govTiers(4)[0].dpr, 3);
  assert.equal(govTiers(NaN)[0].dpr, 1);
  for (const d of [1, 1.5, 2, 2.625, 3, 4]) {
    const t = govTiers(d);
    for (let i = 1; i < t.length; i++) assert.ok(t[i].dpr <= t[i - 1].dpr && (t[i].dpr < t[i - 1].dpr || (t[i].half && !t[i - 1].half)), `${d}: each tier cheaper`);
    for (let i = 1; i < t.length; i++) assert.ok(upCost(t, i) > 1);
  }
  // the calm field's draws: 2 from half to full rate at 60 and 120 Hz, 1 at 30 Hz (both draw every frame there)
  const t3 = govTiers(3);
  assert.equal(upCost(t3, 2, HZ60), 2);
  assert.equal(upCost(t3, 2, HZ120), 2);
  assert.equal(upCost(t3, 2, HZ30), 1);
  assert.equal(upCost(t3, 1, HZ60), 2.25);
});

test("drawEvery: every frame while anything moves fast; a calm field at most 60 draws a second at a full tier, never under 30 at a half tier", () => {
  const full = { dpr: 3, half: false };
  const half = { dpr: 2, half: true };
  for (const I of [HZ120, HZ60, HZ30]) {
    assert.equal(drawEvery(full, I, false), 1);
    assert.equal(drawEvery(half, I, false), 1);
  }
  assert.equal(drawEvery(full, HZ60, true), 1, "60 Hz: every frame");
  assert.equal(drawEvery(full, HZ30, true), 1);
  assert.equal(drawEvery(full, HZ120, true), 2, "120 Hz: a calm drift every second frame, 60 a second");
  assert.equal(drawEvery(half, HZ60, true), 2);
  assert.equal(drawEvery(half, HZ120, true), 4);
  assert.equal(drawEvery(half, HZ30, true), 1, "30 Hz: every frame");
  for (const I of [HZ120, 1000 / 90, 1000 / 72, HZ60, 20, HZ30, 50]) {
    const n = drawEvery(half, I, true);
    assert.ok(n === 1 || n * I <= MIN_DRAW_GAP_MS, `${(1000 / I).toFixed(0)} Hz: a draw every ${(n * I).toFixed(1)} ms`);
    const m = drawEvery(full, I, true);
    assert.ok(m === 1 || m * I <= FULL_DRAW_GAP_MS, `${(1000 / I).toFixed(0)} Hz full: a draw every ${(m * I).toFixed(1)} ms`);
    assert.ok(1000 / (m * I) >= Math.min(59, 1000 / I - 0.01), `${(1000 / I).toFixed(0)} Hz full: ${(1000 / (m * I)).toFixed(0)} draws a second`);
  }
});

test("learnedStart: a new field starts at the tier the last one ran at, one better for each 30 s since", () => {
  assert.equal(learnedStart(0, 0, 0), 0);
  assert.equal(learnedStart(3, 1000, 1000), 3);
  assert.equal(learnedStart(3, 1000, 1000 + LEARN_DECAY_MS - 1), 3);
  assert.equal(learnedStart(3, 1000, 1000 + LEARN_DECAY_MS), 2);
  assert.equal(learnedStart(3, 1000, 1000 + 2.5 * LEARN_DECAY_MS), 1);
  assert.equal(learnedStart(3, 1000, 1000 + 10 * LEARN_DECAY_MS), 0);
  assert.equal(learnedStart(2, -Infinity, 5000), 0, "never learned");
  assert.equal(learnedStart(NaN, 0, 0), 0);
  // a field started below the best tier waits UP_WAIT_MS before its first try up, as after a step down
  const s = govStart(5, 1000, 2);
  assert.equal(s.tier, 2);
  assert.equal(s.lastDown, 1000);
  assert.equal(govStart(5, 1000, 9).tier, 4);
  assert.equal(govStart(5, 1000).lastDown, -Infinity);
});

// ---------- simulated devices

/** A small deterministic random source. */
function rnd(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

/**
 * Runs the governor for `seconds` on a device: `dev({ t, tier, s, n })` returns the frame's delta (ms), the cost of the
 * drawn frame (ms or null), and whether it drew and a gesture was on. Returns the end state and each tier change.
 */
function sim({ seconds, I = HZ60, dpr = 3, dev, start, measured = false }) {
  const tiers = govTiers(dpr);
  let s = start ? start(tiers) : govStart(tiers.length, 0);
  let t = 0;
  let n = 0;
  const changes = [];
  const did = [];
  // `measured`: the governor gets the interval the engine reads from the frame gaps (frameInterval), not the display's
  const gaps = [];
  while (t < seconds * 1000) {
    const f = dev({ t, tier: tiers[s.tier], s, n, I });
    t += f.dt;
    gaps.push(f.dt);
    if (gaps.length > 16) gaps.shift();
    const gI = measured ? frameInterval(gaps) : I;
    const was = s.tier;
    s = govFrame(s, { t, dt: f.dt, I: gI, cost: f.cost === undefined ? null : f.cost, drawn: f.drawn !== false, gesture: !!f.gesture }, tiers);
    if (s.did) did.push({ t, did: s.did });
    if (s.tier !== was) changes.push({ t, from: was, to: s.tier });
    n++;
  }
  return { s, changes, did, tiers };
}

/** A frame that takes `cost` ms of the main thread: late when it does not fit the interval. */
const frameOf = (I, cost) => (cost <= I * 0.95 ? I : I * Math.ceil(cost / (I * 0.95)));
/** The field's cost on a device: `px` ms per million canvas pixels drawn plus `fixed` ms (a 440 by 400 field). */
const costAt = (tier, px, fixed) => fixed + px * ((440 * tier.dpr * 400 * tier.dpr) / 1e6);

/**
 * The engine's loop on a device, a calm drift: each frame draws only on the tier's cadence (drawEvery, at the interval
 * read from the frame gaps, as the engine does); a drawn frame costs `cost({ t, tier })` ms and is late when it does not
 * fit, a skipped one costs nothing; `late({ t, n })` makes a frame late from the rest of the page; `motion({ t })` true
 * while the field moves fast (a fling gliding after the finger has left, the easing after a live update): every frame
 * draws then, and it is no gesture. Returns the end state, each tier change, the draws in the last `tail` ms, and the
 * share of the time spent at each tier.
 */
function simLoop({ seconds, I = HZ60, dpr = 3, cost, late = () => false, motion = () => false, start, tail = 2000 }) {
  const tiers = govTiers(dpr);
  let s = start ? start(tiers) : govStart(tiers.length, 0);
  let t = 0;
  let n = 0;
  let since = 0;
  const gaps = [];
  const changes = [];
  let tailDraws = 0;
  const at = tiers.map(() => 0);
  while (t < seconds * 1000) {
    const gI = frameInterval(gaps);
    const tier = tiers[s.tier];
    const every = drawEvery(tier, gI, !motion({ t }));
    since++;
    const drawn = since >= every;
    if (drawn) since = 0;
    const c = drawn ? cost({ t, tier }) : null;
    let dt = drawn ? frameOf(I, c) : I;
    if (late({ t, n })) dt = Math.max(dt, 2 * I);
    t += dt;
    at[s.tier] += dt;
    gaps.push(dt);
    if (gaps.length > 16) gaps.shift();
    if (drawn && t > seconds * 1000 - tail) tailDraws++;
    const was = s.tier;
    s = govFrame(s, { t, dt, I: frameInterval(gaps), cost: c, drawn, gesture: false }, tiers);
    if (s.tier !== was) changes.push({ t, from: was, to: s.tier, did: s.did });
    n++;
  }
  return { s, changes, tiers, drawsPerS: tailDraws / (tail / 1000), share: at.map((x) => x / t) };
}

test("an iPhone 17 Pro Max at 60 Hz, with the page's own stalls (live updates, scrolls), never loses quality", () => {
  const r = rnd(7);
  const out = sim({
    seconds: 120,
    dev: ({ t, tier, I }) => {
      const cost = costAt(tier, 0.6, 0.8);
      // every 5 s a 150 ms stall (a React update of the whole hub), and 2% of frames late from other work
      const stall = Math.floor(t / 5000) !== Math.floor((t + I) / 5000);
      const dt = stall ? 150 : r() < 0.02 ? 2 * I : frameOf(I, cost);
      return { dt, cost: cost + r() * 0.8 };
    },
  });
  assert.deepEqual(out.changes, [], "no tier change");
  assert.equal(out.s.tier, 0);
});

test("the same phone at 30 Hz (Low Power Mode) and at 120 Hz never loses quality", () => {
  for (const I of [HZ30, HZ120]) {
    const r = rnd(11);
    const out = sim({
      seconds: 90,
      I,
      dev: ({ tier }) => {
        const cost = costAt(tier, 0.6, 0.8);
        return { dt: r() < 0.03 ? 2 * I : frameOf(I, cost), cost: cost + r() };
      },
    });
    assert.deepEqual(out.changes, [], `${(1000 / I).toFixed(0)} Hz`);
  }
});

test("120 Hz (ProMotion with Safari's flag off, or a 120 Hz Android phone): judged as 60 Hz, a page cost of 3 to 7 ms and late frames keep the best tier", () => {
  // the review's cases: 4.25 ms at DPR 3 with 12% of frames late, 6.6 ms with 5% late (both stepped down before), and
  // 4 to 5 ms with 10% late; the calm drift draws 60 a second, a drag or a fling 120
  const cases = [
    { base: 2, k: 0.25, lateP: 0.12 },
    { base: 3, k: 0.4, lateP: 0.05 },
    { base: 3, k: 0.2, lateP: 0.1 },
    { base: 4, k: 0.15, lateP: 0.1 },
  ];
  for (const c of cases) {
    const r = rnd(17);
    const out = simLoop({ seconds: 90, I: HZ120, cost: ({ tier }) => c.base + c.k * tier.dpr * tier.dpr, late: () => r() < c.lateP });
    assert.deepEqual(out.changes, [], `${c.base} + ${c.k} dpr², ${c.lateP * 100}% late`);
    assert.ok(out.drawsPerS >= 50 && out.drawsPerS <= 62, `${out.drawsPerS} calm draws a second (60 less the late frames)`);
  }
  // a field that cannot draw 30 times a second at 120 Hz still steps down
  const heavy = simLoop({ seconds: 10, I: HZ120, cost: ({ tier }) => 4 + 4 * tier.dpr * tier.dpr });
  assert.ok(heavy.s.tier > 0, "a 40 ms field at DPR 3 does step down");
});

test("120 Hz with periodic flings: a window that draws every frame is judged as if drawn 60 times a second (a mid-range phone keeps DPR 3)", () => {
  assert.equal(JUDGE_DRAWS, 60);
  // the Dec 16, 2026 verify's case: 1.5 ms plus 0.5 ms per dpr² (6 ms at DPR 3), 12% of frames late from the page, a
  // fling gliding 1.5 s every 10 s (120 draws a second, no finger down, so judged). Before: down to DPR 2 at its first
  // fling (duty 0.72 with the late frames over 10%) and there 98% of the time
  const flings = ({ t }) => t % 10000 < 1500;
  for (const seed of [17, 23, 31]) {
    const r = rnd(seed);
    const out = simLoop({ seconds: 90, I: HZ120, cost: ({ tier }) => 1.5 + 0.5 * tier.dpr * tier.dpr, late: () => r() < 0.12, motion: flings });
    assert.deepEqual(out.changes, [], `seed ${seed}: ${JSON.stringify(out.changes.slice(0, 3))}`);
    assert.equal(out.share[0], 1, "the whole run at DPR 3");
  }
  // the same flings, the page calm (no late frames), up to 8 ms at DPR 3: still the best tier
  for (const k of [0.5, 0.7]) {
    const out = simLoop({ seconds: 60, I: HZ120, cost: ({ tier }) => 1.5 + k * tier.dpr * tier.dpr, motion: flings });
    assert.deepEqual(out.changes, [], `1.5 + ${k} dpr²`);
  }
  // fields that cannot hold DPR 3 still step down: 14 ms a draw moving all the time (a frame every 16.7 ms, duty 0.84),
  // and 14 ms with the flings (0.84 even judged at 60 draws a second)
  const busy = simLoop({ seconds: 20, I: HZ120, cost: ({ tier }) => 5 + 1 * tier.dpr * tier.dpr, motion: () => true });
  assert.ok(busy.s.tier > 0 && busy.changes[0].t < 5000, `14 ms always moving: tier ${busy.s.tier} at ${busy.changes[0]?.t} ms`);
  const slow = simLoop({ seconds: 30, I: HZ120, cost: ({ tier }) => 5 + 1 * tier.dpr * tier.dpr, motion: flings });
  assert.ok(slow.share[0] < 0.2, `14 ms with flings: ${(slow.share[0] * 100).toFixed(0)}% of the time at DPR 3`);
  // at 60 Hz nothing changes: a window never draws more than 60 times a second there
  const at60 = simLoop({ seconds: 30, cost: ({ tier }) => 3 + 1.2 * tier.dpr * tier.dpr, motion: flings });
  assert.ok(at60.s.tier > 0, "13.8 ms at DPR 3 and 60 Hz still steps down");
});

test("pingCost: the loop's work plus the rendering after the frame's last loop; a ping answered after the next frame's loop, the work only", () => {
  // on time: the frame (ts 1000) ended its loop at 1003 (this field's ping at 1002, the other field's loop to 1003),
  // the message at 1006: 2 ms of work and 3 ms of rendering
  assert.equal(pingCost(2, 1002, 1000, 1006, { ts: 1000, end: 1003 }), 5);
  // this field's loop the last: from its own ping
  assert.equal(pingCost(2, 1004, 1000, 1006, { ts: 1000, end: 1003 }), 4);
  // late: the next frame's loop (ts 1016) has run before the message at 1020; before, 2 + 18 ms, a frame and more
  assert.equal(pingCost(2, 1002, 1000, 1020, { ts: 1016, end: 1018 }), 2);
  // never negative
  assert.equal(pingCost(-1, 1002, 1000, 1001, { ts: 1000, end: 1003 }), 0);
});

test("recovery after a short slowdown (a hot phone, a busy moment): back to the best tier within about 20 s, the steps up probed", () => {
  // the review's model: a 2.5 ms page cost and 0.725 ms a frame per dpr², 9 ms at DPR 3 (duty 0.54: the best tier
  // fits); 8 s at eight times the cost; then light again. Before: back only to DPR 2, never to DPR 3
  const load = (t) => t >= 6000 && t < 14000;
  const out = simLoop({ seconds: 60, cost: ({ t, tier }) => (load(t) ? 8 : 1) * (2.5 + 0.725 * tier.dpr * tier.dpr) });
  const low = Math.max(...out.changes.map((c) => c.to));
  assert.ok(low >= 3, `down to tier ${low} in the slowdown`);
  assert.equal(out.s.tier, 0, JSON.stringify(out.changes));
  const back = out.changes.filter((c) => c.to === 0).at(-1);
  assert.ok(back.t - 14000 <= 20000, `back at DPR 3 ${((back.t - 14000) / 1000).toFixed(1)} s after the load`);
  // (a window that ends just after the load still holds its frames)
  assert.ok(out.changes.filter((c) => c.t > 15500).every((c) => c.to < c.from), "no step down once it is light");
  // the review's headless model (DPR 3 is 12.7 ms, duty 0.76, over the bar): back to DPR 2 at full rate where it ran
  // before the load, never a try at DPR 3
  const hl = simLoop({ seconds: 70, start: (tiers) => govStart(tiers.length, 0, 1), cost: ({ t, tier }) => (load(t) ? 6 : 1) * (1 + 1.3 * tier.dpr * tier.dpr) });
  assert.equal(hl.s.tier, 1, JSON.stringify(hl.changes));
  assert.ok(!hl.changes.some((c) => c.to === 0), "no try at DPR 3");
  assert.ok(hl.drawsPerS >= 58, `${hl.drawsPerS} draws a second: full rate again, not half`);
  // the claim says what these show (Dec 16, 2026 verify: "comes back up as soon as the better tier would stay under the
  // bar" read as a return to DPR 3 every time): back to full rate, and to the best tier when the device can hold it
  const src = readFileSync(new URL("../lib/hub/charts/bubbleGovernor.ts", import.meta.url), "utf8");
  const notes = readFileSync(new URL("../design-lab/landing/HUB-NOTES.md", import.meta.url), "utf8");
  assert.ok(src.includes("After a slowdown it comes back to full rate, and to the best tier when the device can hold it"));
  assert.ok(!src.includes("It comes back up as soon as the better tier would stay under the bar"));
  assert.ok(notes.includes("back to full rate, and back to DPR 3\n  when the device can hold it"));
  assert.ok(!notes.includes("recovery\n  to DPR 3 within about 20 s of a short slowdown"));
});

test("a step up projects every ms as growing with the pixels and draws, and comes back when that fits; a lower start waits first", () => {
  // the review's 'never returns' cases: a page render of 2.5 ms plus a small canvas cost, started at DPR 2 or half rate
  for (const [from, base] of [[1, 2.5], [1, 1.5], [2, 2], [4, 2.5]]) {
    const out = simLoop({ seconds: 60, start: (tiers) => govStart(tiers.length, 0, from), cost: ({ tier }) => base + 0.1 * tier.dpr * tier.dpr });
    assert.equal(out.s.tier, 0, `from tier ${from}, ${base} ms: ${JSON.stringify(out.changes)}`);
    assert.ok(out.changes[0].t >= UP_WAIT_MS, "the first try waits as after a step down");
    assert.ok(out.changes.at(-1).t < 30000, `best tier at ${(out.changes.at(-1).t / 1000).toFixed(1)} s`);
  }
});

test("overload is judged from a start's first frames: a slow phone leaves full resolution before it has drawn a second at it", () => {
  const out = simLoop({ seconds: 5, cost: ({ tier }) => 4 + 4 * tier.dpr * tier.dpr }); // 40 ms at DPR 3
  assert.equal(out.changes[0].from, 0);
  assert.ok(out.changes[0].t < 300, `first step at ${out.changes[0].t.toFixed(0)} ms`);
  assert.equal(out.changes[0].did, "overload");
});

test("a phone busy elsewhere (a third of its frames late, the field's cost small): probed, not blamed, probes back off", () => {
  const r = rnd(3);
  const out = sim({
    seconds: 180,
    dev: ({ I }) => ({ dt: r() < 0.33 ? 2 * I : I, cost: 1.5 }),
  });
  assert.equal(out.s.tier, 0);
  assert.deepEqual(out.changes, []);
  const probes = out.did.filter((d) => d.did === "probe").map((d) => d.t);
  assert.ok(probes.length >= 2 && probes.length <= 6, `${probes.length} probes in 3 minutes`);
  for (let i = 2; i < probes.length; i++) assert.ok(probes[i] - probes[i - 1] > probes[i - 1] - probes[i - 2], "each wait longer");
});

test("a slow phone steps down resolution until the field fits, then stays (no oscillation)", () => {
  const out = sim({
    seconds: 120,
    dev: ({ tier, I }) => {
      const cost = costAt(tier, 9, 1.5); // 19 ms at DPR 3, 8.8 at 2
      return { dt: frameOf(I, cost), cost };
    },
  });
  assert.equal(out.s.tier, 1, "DPR 2, every frame");
  assert.equal(out.changes.length, 1);
  assert.ok(out.changes[0].t < 5000, `stepped down at ${out.changes[0].t.toFixed(0)} ms`);
});

test("a very slow device steps down to the calm half rate, resolution first, and its drift still draws 30 times a second", () => {
  const seen = [];
  const out = sim({
    seconds: 60,
    dev: ({ tier, I }) => {
      const cost = costAt(tier, 30, 6);
      const calm = true;
      const every = drawEvery(tier, I, calm);
      seen.push(every);
      // a skipped frame costs nothing; a drawn one its cost
      return { dt: frameOf(I, cost), cost, drawn: true, every };
    },
  });
  const order = out.changes.map((c) => out.tiers[c.to]);
  assert.ok(order.length >= 2);
  assert.deepEqual(order[0], { dpr: 2, half: false }, "resolution first");
  assert.ok(order.every((t, i) => i === 0 || t.dpr <= order[i - 1].dpr));
  assert.ok(Math.max(...seen) <= 2, "never under 30 draws a second at 60 Hz");
});

test("recovery: heavy for 10 s (another tab, heat), then light: back to the best tier after the wait, once", () => {
  const out = sim({
    seconds: 60,
    dev: ({ t, tier, I }) => {
      const m = t < 10000 ? 5 : 1;
      const cost = costAt(tier, 1.2 * m, 0.6 * m);
      return { dt: frameOf(I, cost), cost };
    },
  });
  assert.equal(out.s.tier, 0);
  assert.equal(out.changes.length, 2, JSON.stringify(out.changes));
  const [down, up] = out.changes;
  assert.ok(down.to === 1 && up.to === 0);
  assert.ok(up.t - down.t >= UP_WAIT_MS, `up ${((up.t - down.t) / 1000).toFixed(1)} s after the step down`);
});

test("a device whose best tier is a cliff (cheap below, too slow at it): each bounce doubles the wait, three end the steps up", () => {
  const out = sim({
    seconds: 400,
    dev: ({ tier, I }) => {
      const cost = tier.dpr > 2.5 ? 22 : 1.6;
      return { dt: frameOf(I, cost), cost };
    },
  });
  const ups = out.changes.filter((c) => c.to < c.from);
  assert.ok(ups.length <= 3, `${ups.length} steps up`);
  assert.equal(out.s.locked, true);
  assert.equal(out.s.tier, 1);
  const downs = out.changes.filter((c) => c.to > c.from);
  for (let i = 1; i < ups.length; i++) assert.ok(ups[i].t - downs[i].t > ups[i - 1].t - downs[i - 1].t, "a longer wait each time");
});

test("raster the loop cannot time (late frames that go when it draws less): the probe finds it and steps down; tries back are few", () => {
  const r = rnd(5);
  const out = sim({
    seconds: 240,
    dev: ({ tier, s, I }) => {
      // the probe's test second draws a calm field at half rate: the lateness goes with it; DPR 2 has none
      const heavy = tier.dpr > 2.5 && s.probing !== 1;
      return { dt: heavy && r() < 0.35 ? 2 * I : I, cost: 2 };
    },
  });
  assert.ok(out.did.some((d) => d.did === "probe"));
  assert.equal(out.changes[0].to, 1, "down to DPR 2");
  assert.ok(out.changes[0].t < 8000, `at ${(out.changes[0].t / 1000).toFixed(1)} s`);
  // its cost is invisible to the loop, so a step up is the only test: each that bounces waits twice as long, and three
  // end them
  const ups = out.changes.filter((c) => c.to < c.from);
  assert.ok(ups.length <= 3, `${ups.length} tries back`);
  assert.equal(out.s.tier, 1);
  assert.equal(out.s.locked, true);
  let atTop = 0;
  for (let i = 0; i < out.changes.length; i++) if (out.changes[i].to === 0) atTop += (out.changes[i + 1] ? out.changes[i + 1].t : 240000) - out.changes[i].t;
  assert.ok(atTop < 0.15 * 240000, `${(atTop / 1000).toFixed(1)} s back at DPR 3`);
});

test("at 30 Hz lateness is never probed (half rate would draw under 30 a second)", () => {
  const r = rnd(9);
  const out = sim({ seconds: 60, I: HZ30, dev: ({ I }) => ({ dt: r() < 0.4 ? 2 * I : I, cost: 2 }) });
  assert.ok(!out.did.some((d) => d.did === "probe"));
  assert.deepEqual(out.changes, []);
});

test("no tier change while a finger or the mouse is on a bubble, and none in the quiet time after a start or a resize", () => {
  const heavy = ({ tier, I }) => {
    const cost = costAt(tier, 9, 1.5);
    return { dt: frameOf(I, cost), cost, gesture: true };
  };
  assert.deepEqual(sim({ seconds: 30, dev: heavy }).changes, [], "a gesture: none");
  const out = sim({
    seconds: 1.4,
    dev: ({ tier, I }) => {
      const cost = costAt(tier, 9, 1.5);
      return { dt: frameOf(I, cost), cost };
    },
  });
  assert.deepEqual(out.changes, [], `nothing in the first ${GOV_QUIET_MS} ms`);
  const q = govQuiet(govStart(5, 0), 50000);
  assert.ok(q.quietUntil >= 50000 + GOV_QUIET_MS && q.probing === 0);
});

test("overload (every drawn frame a long one): down at once, by as many resolution tiers as the cost needs, even in the quiet time", () => {
  const tiers = govTiers(3);
  assert.equal(overloadTier(tiers, 0, 4, 50, HZ60), 1, "50 ms at DPR 3: 22 ms at DPR 2");
  assert.equal(overloadTier(tiers, 0, 4, 200, HZ60), 2, "at most two tiers at once");
  assert.equal(overloadTier(tiers, 2, 4, 40, HZ60), 3, "DPR 1.5 from DPR 2");
  const out = sim({
    seconds: 20,
    dev: ({ tier, I }) => {
      const cost = costAt(tier, 60, 8); // 103 ms at DPR 3: a long task in every frame
      return { dt: frameOf(I, cost), cost };
    },
  });
  assert.equal(out.changes[0].from, 0);
  assert.ok(out.changes[0].t < 1200, `first step at ${out.changes[0].t.toFixed(0)} ms: half a second, then four frames of about 100 ms`);
  assert.ok(out.did.some((d) => d.did === "overload"));
  const last = out.tiers[out.s.tier];
  const cost = costAt(last, 60, 8);
  assert.ok(cost < 3 * HZ60, `settled at DPR ${last.dpr}${last.half ? " half" : ""}, ${cost.toFixed(1)} ms a frame`);
});

test("overload is judged in ms, not in intervals: a phone whose DPR 3 frames take 40 ms leaves DPR 3 within a few frames", () => {
  // the measured case (390, DSF 3, 4x CPU, headless): 35 to 45 ms frames at DPR 3 made the median delta read as a
  // slower screen, and two of those intervals were never reached
  const out = sim({
    seconds: 10,
    measured: true,
    dev: ({ tier, I }) => {
      const cost = costAt(tier, 22, 5); // 40 ms at DPR 3, 20 ms at DPR 2
      return { dt: frameOf(I, cost), cost };
    },
  });
  assert.equal(out.changes[0].from, 0);
  assert.equal(out.changes[0].to, 1, "DPR 2: 20 ms a frame");
  assert.ok(out.changes[0].t < 800, `first step at ${out.changes[0].t.toFixed(0)} ms`);
  assert.equal(out.did[0].did, "overload");
});

test("overload waits half a second after a change: the frames that resize the canvas and rebuild sprites are not evidence", () => {
  // 50 ms frames at DPR 3, then at DPR 2 four 45 ms frames (the rebuild) before it settles at 12 ms
  let since = 0;
  let was = 0;
  const out = sim({
    seconds: 12,
    dev: ({ tier, s, I }) => {
      if (s.tier !== was) {
        was = s.tier;
        since = 0;
      }
      since++;
      const cost = tier.dpr === 3 ? 50 : since <= 4 ? 45 : 12 * (tier.dpr / 2) ** 2;
      return { dt: frameOf(I, cost), cost };
    },
  });
  assert.equal(out.changes[0].to, 1, "DPR 2 from DPR 3: 50 ms is 22 ms at DPR 2");
  assert.ok(out.tiers[out.s.tier].dpr === 2, `settled at DPR ${out.tiers[out.s.tier].dpr}, not lower`);
});

test("overload is never a stall or two: a 300 ms frame (a React update of the hub), or two long frames in a row, change nothing", () => {
  let n = 0;
  const out = sim({
    seconds: 30,
    dev: ({ I }) => {
      n++;
      const stall = n % 300 === 0;
      return { dt: stall ? 300 : I, cost: stall ? 300 : 2 };
    },
  });
  assert.deepEqual(out.changes, []);
  // two long frames in a row every 5 s at 120 Hz (a live update's render, then its paint): still not three of four
  let k = 0;
  const two = sim({
    seconds: 60,
    I: HZ120,
    dev: ({ I }) => {
      k++;
      const stall = k % 600 === 0 || k % 600 === 1;
      return { dt: stall ? 120 : I, cost: stall ? 120 : 2 };
    },
  });
  assert.deepEqual(two.changes, [], "two stalls in a row at 120 Hz");
  const g = sim({
    seconds: 10,
    dev: ({ tier, I }) => {
      const cost = costAt(tier, 60, 8);
      return { dt: frameOf(I, cost), cost, gesture: true };
    },
  });
  assert.deepEqual(g.changes, [], "nor during a gesture");
});

/**
 * The engine's loop as headless Chrome showed it on the slow profiles (Dec 17, 2026 review, 4x CPU): the display holds
 * 60 Hz (a skipped frame absorbs a drawn one's rendering), a calm drift draws on the tier's cadence, every frame while
 * `drag({ t })`; a drawn frame costs `cost(tier, t)`. Returns the end state, each change and the share at each tier.
 */
function simHeld({ seconds, I = HZ60, dpr, cost, drag = () => false, start }) {
  const tiers = govTiers(dpr);
  let s = start ? start(tiers) : govStart(tiers.length, 0);
  let t = 0;
  let since = 0;
  const changes = [];
  const at = tiers.map(() => 0);
  while (t < seconds * 1000) {
    const tier = tiers[s.tier];
    const g = drag({ t });
    const every = drawEvery(tier, I, !g);
    since++;
    const drawn = since >= every;
    if (drawn) since = 0;
    const c = drawn ? cost(tier, t) : null;
    const dt = drawn && c > 0.95 * I ? frameOf(I, c) : I;
    t += dt;
    at[s.tier] += dt;
    const was = s.tier;
    s = govFrame(s, { t, dt, I, cost: c, drawn, gesture: g }, tiers);
    if (s.tier !== was) changes.push({ t, from: was, to: s.tier, did: s.did });
  }
  return { s, changes, tiers, share: at.map((x) => x / t) };
}

test("a half-rate tier is kept only while a drag at every frame fits too (GESTURE_DUTY): a slow phone drags at DPR 1.5, not at 47 a second at DPR 2", () => {
  assert.equal(GESTURE_DUTY, 0.9);
  // the review's slow profiles (412 px at DSF 2.625 and 390 at DSF 3, 4x CPU, headless): 18.5 ms a drawn frame at DPR 2,
  // 12 at DPR 1.5 (3.6 ms plus 3.7 per dpr²). Before: DPR 2 at half rate (calm duty 0.56), where a drag drew 47 a second
  const slow = (tier) => 3.6 + 3.72 * tier.dpr * tier.dpr;
  for (const dpr of [2.625, 3]) {
    const out = simHeld({ seconds: 90, dpr, cost: slow, drag: ({ t }) => t > 30000 && t % 15000 < 3000 });
    const end = out.tiers[out.s.tier];
    assert.deepEqual(end, { dpr: 1.5, half: true }, `DSF ${dpr}: ${JSON.stringify(out.changes)}`);
    assert.ok(out.changes.every((c) => c.to > c.from), "only steps down: no step up that would bounce");
    assert.ok(out.changes.at(-1).t < 10000, `settled at ${(out.changes.at(-1).t / 1000).toFixed(1)} s`);
    assert.ok((slow(end) * JUDGE_DRAWS) / 1000 < GESTURE_DUTY, "a drag at every frame fits there");
    // never further: DPR 1.5 is enough
    assert.ok(!out.changes.some((c) => out.tiers[c.to].dpr < 1.5));
  }
  // a field whose half-rate frame fits a drag keeps DPR 2 (13 ms: full rate is over the bar, a drag at half rate's DPR is not)
  const mid = simHeld({ seconds: 60, dpr: 3, cost: (tier) => 1 + 3 * tier.dpr * tier.dpr });
  assert.deepEqual(mid.tiers[mid.s.tier], { dpr: 2, half: true }, JSON.stringify(mid.changes));
  // a step up from DPR 1.5 to DPR 2 at half rate waits for a cost that would hold a drag there: none while it would not
  const back = simHeld({ seconds: 90, dpr: 3, start: (tiers) => govStart(tiers.length, 0, 3), cost: slow });
  assert.deepEqual(back.changes, [], "18.5 ms at DPR 2 would not hold a drag: it stays");
  const light = simHeld({ seconds: 90, dpr: 3, start: (tiers) => govStart(tiers.length, 0, 3), cost: (tier) => 1 + 0.5 * tier.dpr * tier.dpr });
  assert.equal(light.s.tier, 0, `a light field goes back up: ${JSON.stringify(light.changes)}`);
  // at 30 Hz a drag draws what the calm drift draws: the rule adds nothing there (the iPhone at 30 Hz keeps DPR 3)
  const lpm = simHeld({ seconds: 60, I: HZ30, dpr: 3, cost: (tier) => costAt(tier, 0.6, 0.8) });
  assert.deepEqual(lpm.changes, []);
  // and the slow phone at 30 Hz, started at DPR 2 half rate (a learned tier): a drag there draws 30 a second (duty
  // 0.56), so it is never stepped down for it; it goes back to full rate at DPR 2
  const slow30 = simHeld({ seconds: 60, I: HZ30, dpr: 3, start: (tiers) => govStart(tiers.length, 0, 2), cost: slow, drag: ({ t }) => t % 10000 < 2000 });
  assert.ok(slow30.changes.every((c) => c.to < c.from), JSON.stringify(slow30.changes));
  assert.deepEqual(slow30.tiers[slow30.s.tier], { dpr: 2, half: false });
});

test("a desktop's start (a fine pointer, govStart settle): its first frames, which build every sprite, are not overload evidence", () => {
  assert.equal(OVERLOAD_SETTLE_MS, 500);
  // the review's DSF 2 desktop without canvas acceleration (1440 by 900, the 1038 by 560 field): 3.4 ms plus 4.6 per
  // million canvas pixels (14.1 ms at DPR 2, 9.4 at 1.5, 6.1 at 1), three times that in the 400 ms after a start or a
  // change (42 ms: sprites built and uploaded). Before: an overload at 0.3 s, two tiers down to DPR 1.5, then bounces
  // that left DPR 1 for half the run
  const desk = () => {
    let was = null;
    let since = 0;
    return (tier, t) => {
      if (tier !== was) {
        was = tier;
        since = t;
      }
      const c = 3.4 + 4.6 * ((1038 * 560 * tier.dpr * tier.dpr) / 1e6);
      return t - since < 400 ? 3 * c : c;
    };
  };
  const phone = simHeld({ seconds: 4, dpr: 2, cost: desk() });
  assert.equal(phone.changes[0].did, "overload", "without settle (a phone): out at once, as before");
  assert.ok(phone.changes[0].t < OVERLOAD_SETTLE_MS);
  const out = simHeld({ seconds: 90, dpr: 2, start: (tiers) => govStart(tiers.length, 0, 0, true), cost: desk(), drag: ({ t }) => t > 20000 && t % 20000 < 2000 });
  assert.ok(!out.changes.some((c) => c.did === "overload"), JSON.stringify(out.changes));
  assert.equal(out.changes[0].did, "down");
  assert.ok(out.changes[0].t >= GOV_QUIET_MS, "judged by windows after the quiet time");
  assert.deepEqual(out.tiers[out.s.tier], { dpr: 2, half: true }, "DPR 2 kept, the calm drift at half rate");
  assert.equal(out.changes.length, 1, "no bounce");
  assert.equal(Math.max(...out.changes.map((c) => c.to)), 1, "never DPR 1.5 or 1");
  // a desktop that is overloaded for good still leaves at once after the half second (50 ms at DPR 2, every frame)
  const heavy = simHeld({ seconds: 5, dpr: 2, start: (tiers) => govStart(tiers.length, 0, 0, true), cost: (tier) => 50 * (tier.dpr / 2) ** 2 });
  assert.equal(heavy.changes[0].did, "overload");
  assert.ok(heavy.changes[0].t >= OVERLOAD_SETTLE_MS && heavy.changes[0].t < OVERLOAD_SETTLE_MS + 400, `at ${heavy.changes[0].t.toFixed(0)} ms`);
  assert.equal(govStart(4, 1000, 0, true).lastChange, 1000);
  assert.equal(govStart(4, 1000).lastChange, -Infinity);
});

test("govFrame never changes the state it is given", () => {
  const tiers = govTiers(3);
  let s = govStart(tiers.length, 0);
  let t = 0;
  for (let i = 0; i < 600; i++) {
    t += 40;
    const copy = structuredClone(s);
    const next = govFrame(s, { t, dt: 40, I: HZ60, cost: 25, drawn: true, gesture: false }, tiers);
    assert.deepEqual(s, copy);
    s = next;
  }
  assert.ok(s.tier > 0, "and it did decide");
});

// The Bubbles loop's timing and quality governor (lib/hub/charts/bubbleGovernor.ts, Dec 16, 2026: Jesus on an iPhone
// 17 Pro Max, "The bubbles are quite laggy on mobile"): the display interval, the frame's physics steps, the tiers, the
// draw cadence, and the governor's decisions on simulated devices. A fast phone (60 Hz Safari, 30 Hz Low Power Mode,
// 120 Hz ProMotion, stalls from the rest of the page) never loses quality; a slow one steps down resolution first, then
// the calm drift's cadence (never under about 30 draws a second), recovers, and does not oscillate.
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
  MIN_DRAW_GAP_MS,
  MAX_FRAME_S,
  GOV_QUIET_MS,
  UP_WAIT_MS,
} from "../lib/hub/charts/bubbleGovernor.ts";
import { H_STEP } from "../lib/hub/charts/bubbles.ts";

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
});

test("drawEvery: every frame at a full tier or while anything moves fast; a calm field at a half tier never under 30 draws a second", () => {
  const full = { dpr: 3, half: false };
  const half = { dpr: 2, half: true };
  for (const I of [HZ120, HZ60, HZ30]) {
    assert.equal(drawEvery(full, I, true), 1);
    assert.equal(drawEvery(half, I, false), 1);
  }
  assert.equal(drawEvery(half, HZ60, true), 2);
  assert.equal(drawEvery(half, HZ120, true), 4);
  assert.equal(drawEvery(half, HZ30, true), 1, "30 Hz: every frame");
  for (const I of [HZ120, 1000 / 90, 1000 / 72, HZ60, 20, HZ30, 50]) {
    const n = drawEvery(half, I, true);
    assert.ok(n === 1 || n * I <= MIN_DRAW_GAP_MS, `${(1000 / I).toFixed(0)} Hz: a draw every ${(n * I).toFixed(1)} ms`);
  }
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

// The burns page's fire (Dec 17, 2026): the ramp and spark tints stay clear of the logo's gold, the governor follows
// the hub's Bubbles rules (cost, 60 Hz cap, the probe, hysteresis), the block flare's numbers are clamped, and reduced
// motion draws one still frame. lib/hub/charts/fireShader.ts, fireGovernor.ts and fireFallback.ts are pure, so they
// run here as they run in the browser; FireField.tsx and fire.css are checked as text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  FIRE_FS,
  FIRE_RAMP,
  FIRE_RAMP_AT,
  FIRE_UNIFORMS,
  FIRE_VS,
  SPARK_TINTS,
  fireBase,
  fireShield,
  fireUnit,
  hexRgb,
  rampAt,
} from "../lib/hub/charts/fireShader.ts";
import {
  BURST_SKIP_SLOW,
  FIRE_DOWN,
  FIRE_LEVELS,
  FIRE_OVER_MEAN_SHARE,
  FIRE_OVER_MS,
  FIRE_OVER_SHARE,
  FIRE_PROBE_WAIT_MS,
  FIRE_QUIET_MS,
  FIRE_STILL,
  FIRE_TOP,
  FIRE_UP_WAIT_MS,
  FLARE_DECAY_S,
  FLARE_STAGES,
  burstCount,
  burstPower,
  burstSkip,
  emberDpr,
  emberRate,
  fireDrawEvery,
  fireDrawLevel,
  fireGovFrame,
  fireGovQuiet,
  fireGovStart,
  fireHalf,
  fireHeat,
  fireIsPhone,
  fireJudgeInterval,
  fireStartLevel,
  fireWindowCost,
  flareAmount,
  flareDecay,
  flareRatio,
  flareX,
  sparkCap,
} from "../lib/hub/charts/fireGovernor.ts";
import { heatCell, heatField, heatFlare, heatFloor, heatPalette, heatStep, heatStill } from "../lib/hub/charts/fireFallback.ts";

const GOLD = [0xf5, 0xc5, 0x42];
const dist = (c) => Math.hypot(c[0] - GOLD[0], c[1] - GOLD[1], c[2] - GOLD[2]);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ---------- colours ----------

test("fire colours: every ramp stop and spark tint is 60 or more (RGB distance) from the gold #F5C542", () => {
  for (const hex of [...FIRE_RAMP, ...SPARK_TINTS]) assert.ok(dist(hexRgb(hex)) >= 60, `${hex} is ${dist(hexRgb(hex)).toFixed(1)} from gold`);
});

test("fire colours: every 10% mix between neighbouring stops and tints (and every 1% of the ramp) stays 60 from gold", () => {
  for (const list of [FIRE_RAMP, SPARK_TINTS]) {
    for (let i = 0; i + 1 < list.length; i++) {
      for (let k = 0; k <= 10; k++) {
        const c = mix(hexRgb(list[i]), hexRgb(list[i + 1]), k / 10);
        assert.ok(dist(c) >= 60, `${list[i]} to ${list[i + 1]} at ${k * 10}%: ${dist(c).toFixed(1)}`);
      }
    }
  }
  for (let k = 0; k <= 100; k++) assert.ok(dist(rampAt(k / 100)) >= 60, `rampAt(${k / 100}) ${dist(rampAt(k / 100)).toFixed(1)}`);
});

test("fire colours: rampAt hits each stop at its position, and the shader's ramp is built from the same stops", () => {
  assert.equal(FIRE_RAMP.length, FIRE_RAMP_AT.length);
  FIRE_RAMP_AT.forEach((at, i) => {
    const c = rampAt(at);
    const want = hexRgb(FIRE_RAMP[i]);
    for (let j = 0; j < 3; j++) assert.ok(Math.abs(c[j] - want[j]) < 0.5, `stop ${i}`);
    if (i) assert.ok(at > FIRE_RAMP_AT[i - 1], "positions rise");
  });
  assert.deepEqual([...rampAt(0)], [0, 0, 0]);
  for (const hex of FIRE_RAMP) {
    const [r, g, b] = hexRgb(hex).map((v) => (Math.round((v / 255) * 1000) / 1000).toFixed(3));
    assert.ok(FIRE_FS.includes(`vec3(${r},${g},${b})`), `the shader holds ${hex}`);
  }
  assert.doesNotMatch(FIRE_FS + FIRE_VS, /F5C542|0\.961,0\.773,0\.259/i);
});

test("fire colours: the 2D fallback's palette (wherever it shows) and fire.css's colours stay 60 from gold", () => {
  const pal = heatPalette();
  assert.equal(pal.length, 256);
  for (let i = 0; i < 256; i++) {
    const p = pal[i];
    if (p >>> 24 === 0) continue;
    const c = [p & 255, (p >>> 8) & 255, (p >>> 16) & 255];
    assert.ok(dist(c) >= 60, `palette ${i}: ${c} is ${dist(c).toFixed(1)} from gold`);
  }
  const css = readFileSync(new URL("../app/(swarm)/swarm/burns/_components/fire.css", import.meta.url), "utf8");
  const rgbs = [...css.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)].map((m) => [+m[1], +m[2], +m[3]]);
  assert.ok(rgbs.length >= 8, "the hearth and the grate are in fire.css");
  for (const c of rgbs) assert.ok(dist(c) >= 60, `fire.css ${c}`);
  assert.doesNotMatch(css, /#F5C542|swarm-gold|#D99A1E/i);
});

// ---------- the shader's numbers ----------

test("fire shader: uniforms declared, tongue width and resting height, the shield ellipse", () => {
  for (const u of FIRE_UNIFORMS) assert.match(FIRE_FS, new RegExp(`\\b${u}\\b`), u);
  assert.equal(fireUnit(440), 105);
  assert.equal(fireUnit(1440), 180);
  assert.equal(fireUnit(4000), 190);
  assert.equal(fireUnit(Number.NaN), 105);
  assert.equal(fireBase(440), 1.2);
  assert.equal(fireBase(1440), 0.5);
  const sh = fireShield({ left: 0, top: 272, width: 440, height: 684 }, { left: 20, top: 180, width: 400, height: 240 });
  assert.ok(Math.abs(sh[0] - 0.5) < 1e-9);
  assert.ok(Math.abs(sh[1] - (1 - (300 - 272) / 684)) < 1e-9);
  assert.ok(Math.abs(sh[2] - 230 / 440) < 1e-9);
  assert.ok(Math.abs(sh[3] - 150 / 684) < 1e-9);
  assert.deepEqual(fireShield({ left: 0, top: 0, width: 0, height: 0 }, { left: 0, top: 0, width: 10, height: 10 }), [0.5, 1.2, 0.35, 0.3]);
  const tiny = fireShield({ left: 0, top: 0, width: 1000, height: 1000 }, { left: 490, top: 490, width: 2, height: 2 });
  assert.equal(tiny[2], 0.12);
  assert.equal(tiny[3], 0.1);
});

// ---------- the governor ----------

const I60 = 1000 / 60;
const I120 = 1000 / 120;
const I30 = 1000 / 30;
/** Frames from t0 for ms: dt(k) the delta, I the display interval, cost the drawn frames' cost, drawn(k). */
function run(g, { t0 = 0, ms, I = I60, dt = () => I, cost = 1, drawn = () => true }) {
  let t = t0;
  const did = [];
  for (let k = 0; t - t0 < ms; k++) {
    const d = dt(k);
    t += d;
    const dr = drawn(k);
    g = fireGovFrame(g, { t, dt: d, I, cost: dr ? (typeof cost === "function" ? cost(k) : cost) : null, drawn: dr });
    if (g.did) did.push([Math.round(t), g.did, g.level]);
  }
  return { g, t, did };
}

/** As run, but stops after the first frame where stop(g) holds. */
function runTo(g, opts, stop) {
  const { t0 = 0, ms, I = I60, dt = () => I, cost = 1 } = opts;
  let t = t0;
  const did = [];
  for (let k = 0; t - t0 < ms; k++) {
    const d = dt(k);
    t += d;
    g = fireGovFrame(g, { t, dt: d, I, cost, drawn: true });
    if (g.did) did.push([Math.round(t), g.did, g.level]);
    if (stop(g)) break;
  }
  return { g, t, did };
}

test("fire governor: levels, start level, 60 Hz cap (a 120 Hz screen draws every second frame and is judged as 60)", () => {
  assert.equal(FIRE_LEVELS.length, 4);
  assert.equal(FIRE_TOP, 3);
  assert.deepEqual(FIRE_LEVELS.map((l) => l.scale), [0.28, 0.38, 0.5, 0.62]);
  assert.equal(FIRE_LEVELS[0].half, true);
  assert.ok(fireIsPhone(440) && !fireIsPhone(1440) && !fireIsPhone(Number.NaN));
  assert.equal(fireStartLevel(440), 2);
  assert.equal(fireStartLevel(1440), 3);
  assert.equal(fireDrawEvery(I120), 2);
  assert.equal(fireDrawEvery(1000 / 144), 2);
  assert.equal(fireDrawEvery(I60), 1);
  assert.equal(fireDrawEvery(I30), 1);
  assert.equal(fireDrawEvery(Number.NaN), 1);
  assert.ok(Math.abs(fireJudgeInterval(I120) - I60) < 1e-9);
  assert.ok(Math.abs(fireJudgeInterval(I30) - I30) < 1e-9);
  // a field drawn on every frame of a 120 Hz screen at 4.5 ms is judged as 60 draws a second (27%), not 54%
  const r = run(fireGovStart(3), { ms: 6000, I: I120, cost: 4.5 });
  assert.equal(r.g.level, 3);
  assert.ok(r.g.last && r.g.last.duty < FIRE_DOWN && r.g.last.duty > 0.25, `duty ${r.g.last?.duty}`);
});

test("fire governor: steps down when the fire's frames take over 35% of the time, and not under it", () => {
  const busy = run(fireGovStart(3), { ms: 3000, cost: 7 });
  assert.equal(busy.g.level, 2);
  assert.deepEqual(busy.did[0].slice(1), ["down", 2]);
  assert.ok(busy.did[0][0] >= FIRE_QUIET_MS, "nothing is judged in the first 1.5 s");
  assert.equal(busy.g.fails[3], 1);
  const ok = run(fireGovStart(3), { ms: 6000, cost: 4 });
  assert.equal(ok.g.level, 3);
  assert.deepEqual(ok.did, []);
  // level 0 is the floor
  assert.equal(run(fireGovStart(0), { ms: 4000, cost: 12 }).g.level, 0);
});

test("fire governor: an overload (three of four frames over 33 ms) steps down at once, after the settle time", () => {
  const r = run(fireGovStart(2), { ms: 900, dt: () => 45, cost: 40 });
  assert.equal(r.g.level, 1);
  assert.equal(r.did[0][1], "overload");
  assert.ok(r.did[0][0] >= 500 && r.did[0][0] < FIRE_QUIET_MS, `at ${r.did[0][0]} ms`);
});

test("fire governor: slow frames with a small cost start the probe; went and back steps down, else the wait doubles", () => {
  // every other frame takes two intervals (half the frames slow), the cost is tiny: not the CPU
  const slow = (k) => (k % 2 ? 2 * I60 : I60);
  let r = run(fireGovStart(3), { ms: 3100, dt: slow, cost: 0.5 });
  const probe = r.did.find((d) => d[1] === "probe");
  assert.ok(probe, "a probe started");
  assert.equal(r.g.probing, 1);
  assert.equal(fireDrawLevel(r.g), 2, "the test second draws the next level down");
  assert.equal(fireHalf(r.g), false);
  assert.equal(r.g.level, 3);
  // the test second is smooth (the fire was the cause), the second after is slow again: down
  r = run(r.g, { t0: r.t, ms: 1050, cost: 0.5 });
  assert.equal(r.g.probing, 2);
  r = run(r.g, { t0: r.t, ms: 1050, dt: slow, cost: 0.5 });
  assert.equal(r.g.level, 2);
  assert.ok(r.did.some((d) => d[1] === "down"));
  assert.equal(r.g.fails[3], 1);

  // the probe changes nothing (the page or the system is slow): the level stays, the next probe waits twice as long
  let s = run(fireGovStart(3), { ms: 3100, dt: slow, cost: 0.5 });
  assert.equal(s.g.probing, 1);
  s = run(s.g, { t0: s.t, ms: 2100, dt: slow, cost: 0.5 });
  assert.equal(s.g.level, 3);
  assert.ok(s.did.some((d) => d[1] === "probe-no"));
  assert.equal(s.g.probeWait, FIRE_PROBE_WAIT_MS * 2);
  assert.ok(s.g.nextProbe >= s.t + FIRE_PROBE_WAIT_MS);
  assert.equal(fireDrawLevel(s.g), 3);
});

test("fire governor: at a 30 Hz cadence the probe tells a GPU bound fire from Low Power Mode", () => {
  // Low Power Mode: 30 a second whatever the fire does. The probe finds nothing; the level stays and never steps up.
  const lp = run(fireGovStart(2), { ms: 20000, I: I30, cost: 0.5 });
  assert.equal(lp.g.level, 2);
  assert.ok(lp.did.some((d) => d[1] === "probe-no"));
  assert.ok(!lp.did.some((d) => d[1] === "up" || d[1] === "down"));
  // a GPU bound fire: 30 a second, 60 while the probe draws one level down
  let gpu = run(fireGovStart(3), { ms: 3100, I: I30, cost: 0.5 });
  assert.equal(gpu.g.probing, 1);
  gpu = run(gpu.g, { t0: gpu.t, ms: 1050, I: I60, cost: 0.5 });
  gpu = run(gpu.g, { t0: gpu.t, ms: 1100, I: I30, cost: 0.5 });
  assert.equal(gpu.g.level, 2);
});

test("fire governor: a fire under 30 a second steps down whatever its cost and its probe, to level 0, and stays", () => {
  assert.equal(FIRE_OVER_MS, 35);
  assert.equal(FIRE_OVER_SHARE, 0.75);
  // Dec 18 review: SwiftShader at 1440 px held 19 to 22 a second at the top level, the cost under 1 ms, every probe
  // "no" (one level down was still slow). frameInterval reads 48 ms frames as a 30 Hz display (I30), so the rule is a
  // fixed 35 ms, not the display's frame and a half (50 ms there).
  const r = run(fireGovStart(3), { ms: 20000, I: I30, dt: () => 48, cost: 0.5 });
  assert.equal(r.g.level, 0);
  assert.deepEqual(
    r.did.filter((d) => d[1] === "overload").map((d) => d[2]),
    [2, 1, 0],
  );
  assert.ok(r.did[0][0] < 2600, `the first step down with the first judged window, at ${r.did[0][0]} ms`);
  assert.ok(!r.did.some((d) => d[1] === "up" || d[1] === "probe"), "no probe, and never back up while that slow");
  assert.ok(r.g.last && r.g.last.over === 1 && Math.abs(r.g.last.dt - 48) < 1e-9);
  // the same at 60 Hz (a GPU that holds the fire to 22 a second on a 60 Hz screen)
  assert.equal(run(fireGovStart(2), { ms: 12000, dt: () => 45, cost: 0.5 }).g.level, 0);
  // Low Power Mode, 30 a second (33.3 ms, a little jitter): under the rule, the level stays
  const lp = run(fireGovStart(3), { ms: 12000, I: I30, dt: (k) => I30 + (k % 2 ? 1.2 : -1.2), cost: 0.5 });
  assert.equal(lp.g.level, 3);
  assert.ok(!lp.did.some((d) => d[1] === "overload" || d[1] === "down"));
  // a block's update: three long frames (60 ms) in every 50 on a 60 Hz screen, the rest on time; nothing steps down
  const blocks = run(fireGovStart(3), { ms: 15000, dt: (k) => (k % 50 < 3 ? 60 : I60), cost: 0.5 });
  assert.equal(blocks.g.level, 3);
  assert.ok(!blocks.did.some((d) => d[1] === "overload" || d[1] === "down" || d[1] === "probe"));
  // two thirds of the frames at 40 ms and a third on time (a mean of 32 ms, 31 a second): a probe's matter, not the rule's
  const some = run(fireGovStart(3), { ms: 2600, dt: (k) => (k % 3 ? 40 : I60), cost: 0.5 });
  assert.ok(!some.did.some((d) => d[1] === "overload"));
  // 27 a second as a GPU bound fire draws it at 30 Hz pacing: three frames of 33.3 ms and two of 50 in every five (a
  // mean of 40 ms, 40% over 35 ms): down with the first judged window
  assert.equal(FIRE_OVER_MEAN_SHARE, 0.25);
  const mix = run(fireGovStart(2), { ms: 2700, I: I30, dt: (k) => (k % 5 < 3 ? I30 : 50), cost: 0.5 });
  assert.deepEqual(mix.did.map((d) => d.slice(1)), [["overload", 1]]);
  assert.ok(mix.g.last.dt > FIRE_OVER_MS && mix.g.last.over >= 0.35 && mix.g.last.over < FIRE_OVER_SHARE);
  // Low Power Mode with one 300 ms stall a second (a mean of 42 ms, 3% over): not the rule's, the level stays
  const stall = run(fireGovStart(2), { ms: 12000, I: I30, dt: (k) => (k % 30 === 29 ? 300 : I30), cost: 0.5 });
  assert.ok(!stall.did.some((d) => d[1] === "overload" || d[1] === "down"));
  assert.equal(stall.g.level, 2);
});

test("fire governor: the probe blames the level when every frame stays slow but 15% shorter one level down", () => {
  // 30 a second at the top level (33 ms, under FIRE_OVER_MS), 37 a second one level down (27 ms), 30 again after:
  // every frame slow (over 25 ms) in all three seconds, so the slow share never "went"
  const at = (ms) => () => ms;
  const start = runTo(fireGovStart(3), { ms: 6000, I: I30, dt: at(33), cost: 0.5 }, (g) => g.probing === 1);
  assert.equal(start.g.probing, 1);
  assert.ok(Math.abs(start.g.probeDt - 33) < 1e-9 && start.g.probeLate === 1);
  const test1 = runTo(start.g, { t0: start.t, ms: 3000, I: 27, dt: at(27), cost: 0.5 }, (g) => g.probing === 2);
  assert.ok(Math.abs(test1.g.probeTestDt - 27) < 1e-9 && test1.g.probeTestLate === 1);
  const after = runTo(test1.g, { t0: test1.t, ms: 3000, I: I30, dt: at(33), cost: 0.5 }, (g) => g.probing === 0);
  assert.equal(after.g.level, 2);
  assert.equal(after.did.at(-1)[1], "down");
  assert.equal(after.g.fails[3], 1);
  // 31 ms in the test (6% shorter): the level stays, the next probe waits twice as long
  const t2 = runTo(start.g, { t0: start.t, ms: 3000, I: 31, dt: at(31), cost: 0.5 }, (g) => g.probing === 2);
  const no = runTo(t2.g, { t0: t2.t, ms: 3000, I: I30, dt: at(33), cost: 0.5 }, (g) => g.probing === 0);
  assert.equal(no.g.level, 3);
  assert.equal(no.did.at(-1)[1], "probe-no");
  // 27 ms in the test and still 27 after (the page got faster on its own): not the fire, the level stays
  const t3 = runTo(start.g, { t0: start.t, ms: 3000, I: 27, dt: at(27), cost: 0.5 }, (g) => g.probing === 2);
  const same = runTo(t3.g, { t0: t3.t, ms: 3000, I: 27, dt: at(27), cost: 0.5 }, (g) => g.probing === 0);
  assert.equal(same.g.level, 3);
});

test("fire governor: the probe blames the level when the slow frames all but went, and were slow again after", () => {
  // half the frames slow at the start; one in ten during the test (a fifth of the share); one in five after, at 26 ms
  // (slow, but the mean frame barely longer, so only this rule can blame the level)
  const half = (k) => (k % 2 ? 2 * I60 : I60);
  const start = runTo(fireGovStart(3), { ms: 6000, dt: half, cost: 0.5 }, (g) => g.probing === 1);
  assert.ok(start.g.probeLate > 0.45 && start.g.probeLate < 0.55, `start ${start.g.probeLate}`);
  const test1 = runTo(start.g, { t0: start.t, ms: 3000, dt: (k) => (k % 10 ? I60 : 2 * I60), cost: 0.5 }, (g) => g.probing === 2);
  assert.ok(test1.g.probeTestLate <= 0.25 * start.g.probeLate, `test ${test1.g.probeTestLate}`);
  const fifth = (k) => (k % 5 ? I60 : 26);
  const after = runTo(test1.g, { t0: test1.t, ms: 3000, dt: fifth, cost: 0.5 }, (g) => g.probing === 0);
  assert.ok(after.g.last.slow >= 0.15 && after.g.last.slow < 0.75 * start.g.probeLate, `after ${after.g.last.slow}`);
  assert.ok(after.g.last.dt < 1.1 * test1.g.probeTestDt, "the mean frame alone would not blame it");
  assert.equal(after.g.level, 2);
  assert.equal(after.did.at(-1)[1], "down");
  // still one in ten after (the slowness went on its own): the level stays
  const calm = runTo(test1.g, { t0: test1.t, ms: 3000, dt: (k) => (k % 10 ? I60 : 2 * I60), cost: 0.5 }, (g) => g.probing === 0);
  assert.equal(calm.g.level, 3);
  assert.equal(calm.did.at(-1)[1], "probe-no");
});

test("fire governor: steps up after 4 calm windows, 8 s after a step down, never to a level stepped down from twice", () => {
  const up = run(fireGovStart(2), { ms: 7000, cost: 0.5 });
  assert.equal(up.g.level, 3);
  const at = up.did.find((d) => d[1] === "up")[0];
  // the first judged window closes after the quiet 1.5 s (at 2 s), the fourth calm one at 5 s
  assert.ok(at >= 4900 && at < 6100, `up at ${at}`);
  // 8 s after the last step down
  let g = run(fireGovStart(3), { ms: 2600, cost: 7 }).g;
  assert.equal(g.level, 2);
  const downAt = g.lastDown;
  const back = run(g, { t0: downAt, ms: 12000, cost: 0.5 });
  const upAt = back.did.find((d) => d[1] === "up")?.[0];
  assert.ok(upAt !== undefined && upAt - downAt >= FIRE_UP_WAIT_MS, `up ${upAt} after the down at ${downAt}`);
  // a level that failed twice stays out of reach
  g = { ...fireGovStart(2), fails: [0, 0, 0, 2] };
  assert.equal(run(g, { ms: 20000, cost: 0.5 }).g.level, 2);
});

test("fire governor: a restart (in view, the tab shown, a resize) is quiet for 1.5 s and ends a probe; window cost", () => {
  const g = { ...fireGovStart(3, 0), probing: 1, calm: 3, lateWins: 1 };
  const q = fireGovQuiet(g, 10000);
  assert.equal(q.probing, 0);
  assert.equal(q.calm, 0);
  assert.ok(q.quietUntil >= 10000 + FIRE_QUIET_MS);
  assert.equal(q.win.t0, 10000);
  assert.equal(fireWindowCost([1, 2, 3]), 0, "too few frames to judge");
  assert.equal(fireWindowCost([1, 1, 1, 1, 1, 1, 1, 1, 1, 50]), 1, "the highest tenth is left out");
  // the state is never mutated
  const s = fireGovStart(3, 0);
  const copy = JSON.stringify(s);
  fireGovFrame(s, { t: 5000, dt: 16.7, I: I60, cost: 30, drawn: true });
  assert.equal(JSON.stringify(s), copy);
});

// ---------- the block flare ----------

test("fire flare: amount, x, burst and decay are clamped; heat follows the burn rate", () => {
  assert.equal(flareRatio(0.28, 0.14), 2);
  assert.equal(flareRatio(Number.NaN, 0.14), 0);
  assert.equal(flareRatio(0.1, 0), 0);
  assert.equal(flareAmount(0.14, 0.14), 1.25);
  assert.equal(flareAmount(1000, 0.14), 1.25);
  assert.equal(flareAmount(0.07, 0.14), 1);
  assert.equal(flareAmount(-1, 0.14), 0.75);
  assert.equal(flareX(0), 0.32);
  assert.ok(Math.abs(flareX(1) - 0.68) < 1e-12);
  assert.equal(flareX(7), flareX(1));
  assert.equal(flareX(Number.NaN), 0.5);
  assert.equal(burstCount(0.14, 0.14, true), 54);
  assert.equal(burstCount(0.14, 0.14, false), 110);
  assert.equal(burstCount(0.001, 0.14, true), Math.round(54 * 0.6));
  assert.equal(burstCount(9, 0.14, false), 220);
  // half at levels 0 and 1, whole at 2 and 3
  assert.equal(burstCount(0.14, 0.14, false, 3), 110);
  assert.equal(burstCount(0.14, 0.14, true, 2), 54);
  assert.equal(burstCount(0.14, 0.14, true, 1), 27);
  assert.equal(burstCount(0.14, 0.14, false, 0), 55);
  // no burst while a level is tested, or after a window with 30% slow frames or more
  assert.equal(BURST_SKIP_SLOW, 0.3);
  const last = (slow) => ({ duty: 0.1, late: slow, slow, over: 0, cost: 1, dt: 20 });
  assert.equal(burstSkip({ probing: 0, last: null }), false);
  assert.equal(burstSkip({ probing: 1, last: null }), true);
  assert.equal(burstSkip({ probing: 2, last: last(0) }), true);
  assert.equal(burstSkip({ probing: 0, last: last(0.29) }), false);
  assert.equal(burstSkip({ probing: 0, last: last(0.3) }), true);
  const fx = readFileSync(new URL("../app/(swarm)/swarm/burns/_components/FireField.tsx", import.meta.url), "utf8");
  assert.match(fx, /burst = pin === null && burstSkip\(gov\) \? 0 : burstCount\(step, rate, phone, level\);/);
  assert.equal(burstPower(0, 0.14), 0.6);
  assert.equal(burstPower(9, 0.14), 1.6);
  assert.equal(sparkCap(true, 3), 170);
  assert.equal(sparkCap(false, 3), 340);
  assert.equal(sparkCap(true, 0), Math.round(170 * 0.35));
  assert.equal(sparkCap(true, 99), 170);
  assert.equal(emberRate(true, 1, 3), 11);
  assert.equal(emberRate(false, 1, 3), 24);
  assert.equal(emberDpr(3, 3), 2);
  assert.equal(emberDpr(3, 1), 1.5);
  assert.equal(emberDpr(0, 2), 1);
  assert.equal(fireHeat(0.14), 1);
  assert.equal(fireHeat(0.01), 0.6);
  assert.equal(fireHeat(5), 1.4);
  assert.equal(fireHeat(Number.NaN), 1);
  assert.ok(Math.abs(flareDecay(1, FLARE_DECAY_S * 1000 / 1000) - Math.exp(-1)) < 1e-9);
  assert.equal(flareDecay(0.002, 0.1), 0);
  assert.equal(flareDecay(1, -5), 1);
  assert.deepEqual({ ...FLARE_STAGES }, { flare: 0, hero: 1, panels: 2, rest: 3 });
});

// ---------- reduced motion ----------

test("fire reduced motion: one still frame at 7.3 s (or 70 fallback steps), no embers, no sparks, no flare", () => {
  assert.deepEqual({ ...FIRE_STILL }, { t: 7.3, fallbackSteps: 70, embers: false, sparks: false, flare: false });
  const src = readFileSync(new URL("../app/(swarm)/swarm/burns/_components/FireField.tsx", import.meta.url), "utf8");
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /addEventListener\("change"/, "the media query's change listener");
  assert.match(src, /stillDraws\+\+/);
  const css = readFileSync(new URL("../app/(swarm)/swarm/burns/_components/fire.css", import.meta.url), "utf8");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /html:not\(\[data-js\]\) \.fire-gl/);
});

// ---------- the canvas 2D fallback ----------

test("fire fallback: the heat field is repeatable, lights up, takes a flare, and its floor is clamped", () => {
  assert.equal(heatCell(true), 5);
  assert.equal(heatCell(false), 6);
  assert.equal(heatFloor(684), 273.6);
  assert.equal(heatFloor(100), 90);
  assert.equal(heatFloor(5000), 300);
  assert.equal(heatFloor(Number.NaN), 90);
  const a = heatField(440, 684, 5, heatFloor(684), 7);
  const b = heatField(440, 684, 5, heatFloor(684), 7);
  heatStill(a, FIRE_STILL.fallbackSteps);
  heatStill(b, FIRE_STILL.fallbackSteps);
  assert.deepEqual(a.px, b.px, "the same seed draws the same still");
  const lit = a.px.reduce((n, p) => n + (p >>> 24 > 0 ? 1 : 0), 0);
  assert.ok(lit > a.gw * 10, `lit cells ${lit}`);
  heatFlare(a, 9, 2);
  assert.equal(a.flare, 1.25);
  assert.equal(a.flareX, 1);
  heatStep(a, 1, FLARE_DECAY_S);
  assert.ok(Math.abs(a.flare - 1.25 * Math.exp(-1)) < 1e-6);
});

// ---------- the site's rules, in this build's files ----------

test("fire files: no en or em dash, no dash arrays, no #55555B, no other data sources, no URL flags", () => {
  const files = [
    "../lib/hub/charts/fireShader.ts",
    "../lib/hub/charts/fireGovernor.ts",
    "../lib/hub/charts/fireFallback.ts",
    "../app/(swarm)/swarm/burns/_components/FireField.tsx",
    "../app/(swarm)/swarm/burns/_components/fire.css",
    "../design-lab/landing/burns-og/share-og.html",
    "../design-lab/landing/burns-og/render.mjs",
  ];
  for (const f of files) {
    const s = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(s, /[\u2013\u2014]/, `${f}: en or em dash`);
    assert.doesNotMatch(s, /stroke-dasharray|setLineDash/i, f);
    assert.doesNotMatch(s, /#55555B/i, f);
    assert.doesNotMatch(s, /taostats|tao\.app/i, f);
    assert.doesNotMatch(s, /https?:\/\/(?!www\.w3\.org\/)/, `${f}: no hosts`);
  }
  assert.doesNotMatch(readFileSync(new URL(import.meta.url), "utf8"), /[\u2013\u2014]/, "this file: en or em dash");
  const fx = readFileSync(new URL("../app/(swarm)/swarm/burns/_components/FireField.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(fx, /location\.(search|hash)|searchParams|URLSearchParams/, "no URL flags");
  assert.doesNotMatch(fx, /#F5C542|swarm-gold|#D99A1E/i, "no gold in the fire");
});

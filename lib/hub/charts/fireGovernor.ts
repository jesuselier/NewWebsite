// The burns page's fire: its quality levels, the governor that picks one, and the block flare's numbers (Dec 17, 2026).
// Pure: no DOM and no clock; app/(swarm)/swarm/burns/_components/FireField.tsx measures on the device and hands the
// numbers in, as the hub's Bubbles do with lib/hub/charts/bubbleGovernor.ts, whose rules this follows:
// - the display's interval from the last rAF deltas (frameInterval); the fire draws at most about 60 times a second, so
//   a 120 Hz screen draws every second frame and is judged as a 60 Hz one, and Low Power Mode is judged at its 30 Hz;
// - the cost it reads is the loop's own work plus the rendering that follows it, up to a MessageChannel ping (pingCost),
//   never the frame rate alone;
// - windows of 1 s, judged from 1.5 s after a start, a resize or a level change;
// - down a level when the fire's frames take over 35% of the time (FIRE_DOWN);
// - slow frames with a small cost (15% of frames over 25 ms, a 60 Hz frame and a half, two windows in a row) are tested
//   before they are blamed: the probe draws the fire as the next level down (buffer size, octaves) for a second,
//   then restores it; the level steps down when the slow frames went with the probe and came back after it, when they
//   all but went (a quarter of the share or less) and were a probe's share again after it, or when the frames got 15% shorter with the
//   probe and 10% longer again after it even though nearly all of them stay slow (a GPU bound fire at 20 to 30 a
//   second, where one level down is still slow: Dec 18 review, SwiftShader at 1440 px held 19 to 22 a second at the
//   top level with every probe "no"). Those are the fire's own GPU time, invisible to JS, as in Safari, or a GPU that
//   holds every frame to 30 a second; otherwise the page or the system is slow, or the display runs at 30 Hz, and the
//   level stays. Unlike the Bubbles' probe (half rate), this one also runs at a 30 Hz cadence, where a GPU bound fire
//   and Low Power Mode look the same until tested, and a softer fire for a second does not show where 15 frames a
//   second would;
// - up a level after 4 calm windows (cost under 16%, under 3% late), 8 s or more after the last step down, and never to
//   a level that has failed (been stepped down from) twice;
// - an overload (three of the last four drawn frames over 33 ms: not even 30 a second) steps down at once;
// - so does a window whose frames come under 30 a second, whatever their cost (three quarters of its rAF intervals
//   over 35 ms, or a quarter of them with the mean over 35 ms too: 27 a second, a mix of 33 and 50 ms frames, is the
//   second; Dec 18 harness, SwiftShader at 1440 px, 27 a second at level 2 and 34 at level 1): the GPU's time, which
//   the cost never sees. A fixed 35 ms, not the display's interval: frameInterval
//   reads 20 frames a second as a 30 Hz display (it returns at most 33.3 ms). A whole window, not four frames: a
//   block's update and its burst take one to three long frames, which must not count. Low Power Mode's 30 a second
//   (33.3 ms) stays under it; a fire that only reaches 15 there steps down, which is right.
// frameTiming.ts, not bubbleGovernor.ts: a module with no imports, so the burns page never loads the Bubbles' code
import { FULL_DRAW_GAP_MS, frameInterval, pingCost } from "./frameTiming.ts";

export { frameInterval, pingCost };

/** A quality level: the fire buffer's pixels per CSS px, the fbm octaves, the particle budget, and half-rate fire. */
export type FireLevel = { scale: number; oct: number; budget: number; half: boolean };

/** The levels, worst first (the Inferno prototype's table): level 0 draws the fire every other frame. */
export const FIRE_LEVELS: readonly FireLevel[] = [
  { scale: 0.28, oct: 3, budget: 0.35, half: true },
  { scale: 0.38, oct: 4, budget: 0.55, half: false },
  { scale: 0.5, oct: 5, budget: 0.8, half: false },
  { scale: 0.62, oct: 5, budget: 1, half: false },
];
export const FIRE_TOP = FIRE_LEVELS.length - 1;

/** A screen under this many CSS px wide is a phone: it starts at level 2, with the phone's spark counts. */
export const FIRE_PHONE_W = 700;
export const fireIsPhone = (w: number): boolean => Number.isFinite(w) && w < FIRE_PHONE_W;
/** The level a field starts at: 2 on a phone, 3 on a desktop. */
export const fireStartLevel = (w: number): number => (fireIsPhone(w) ? 2 : 3);

/** How often the loop draws (every nth rAF frame): every frame up to 60 Hz, every second at 120 Hz. */
export function fireDrawEvery(I: number): number {
  return Number.isFinite(I) && I > 0 ? Math.max(1, Math.floor(FULL_DRAW_GAP_MS / I)) : 1;
}
/** The interval a window is judged at: the display's, but never shorter than 60 Hz's. */
export const fireJudgeInterval = (I: number): number => Math.max(Number.isFinite(I) && I > 0 ? I : 1000 / 60, 1000 / 60);

export const FIRE_WINDOW_MS = 1000;
/** Windows are judged once there are this many frames too (a slow device's frames are long). */
export const FIRE_WINDOW_FRAMES = 12;
export const FIRE_QUIET_MS = 1500;
/** Down when the fire's frames take more than this share of the time. */
export const FIRE_DOWN = 0.35;
/** A calm window: under this share, and under FIRE_CALM_LATE late. */
export const FIRE_CALM = 0.16;
export const FIRE_CALM_LATE = 0.03;
/** A frame is late when its delta is over this many (judged) intervals. */
export const FIRE_LATE_FACTOR = 1.5;
/** Lateness that starts a probe (two windows in a row), with a cost under FIRE_DOWN. */
export const FIRE_PROBE_LATE = 0.15;
export const FIRE_UP_WINDOWS = 4;
export const FIRE_UP_WAIT_MS = 8000;
/** A level stepped down from this many times is never stepped up to again. */
export const FIRE_FAIL_MAX = 2;
export const FIRE_OVERLOAD_MS = 1000 / 30;
export const FIRE_OVERLOAD_N = 4;
/** A window whose rAF intervals are this share or more over FIRE_OVER_MS steps down. */
export const FIRE_OVER_SHARE = 0.75;
/** So does one with this share or more over it and its mean interval over FIRE_OVER_MS (one long stall is not a quarter). */
export const FIRE_OVER_MEAN_SHARE = 0.25;
/** A long frame for that rule: under 28.6 a second (a fire held to 30 a second jitters around 33.3 ms, and stays). */
export const FIRE_OVER_MS = 35;
/** Frames this soon after a start or a change are not overload evidence (buffers resized, shaders warmed). */
export const FIRE_SETTLE_MS = 500;
/**
 * The probe blames the level when the slow share in its test second was at most FIRE_PROBE_WENT of the share that
 * started it, and in the second after at least FIRE_PROBE_BACK of it and FIRE_PROBE_GAP over the test's. One level
 * down takes part of a GPU bound fire's time, not all of it (Dec 17 harness at 1440 px: 64% slow, 45% one level down,
 * 73% restored), so the test asks for a quarter fewer slow frames, not half.
 */
export const FIRE_PROBE_WENT = 0.75;
export const FIRE_PROBE_BACK = 0.75;
export const FIRE_PROBE_GAP = 0.1;
/** The slow share all but went in the test second (at most this share of the start's) and was FIRE_PROBE_LATE or more after it: down. */
export const FIRE_PROBE_STRONG = 0.25;
/** The test second's mean frame interval this much shorter than the start's, and the second after's FIRE_PROBE_SLOWER longer than the test's: down. */
export const FIRE_PROBE_FASTER = 0.15;
export const FIRE_PROBE_SLOWER = 0.1;
/** The first probe may start at once; after one that blamed nothing, the next waits this long, doubling to 120 s. */
export const FIRE_PROBE_WAIT_MS = 10000;

/** One rAF frame, as the engine saw it. */
export type FireSample = {
  /** the frame's timestamp, ms */
  t: number;
  /** ms since the frame before (0 for the first after a start) */
  dt: number;
  /** the display interval (frameInterval), ms */
  I: number;
  /** the cost of the last drawn frame whose cost is known (pingCost), ms; null when none is new */
  cost: number | null;
  /** whether this frame drew */
  drawn: boolean;
};

type Win = { t0: number; n: number; late: number; slow: number; over: number; sumDt: number; drawn: number; costs: number[] };

export type FireGov = {
  level: number;
  top: number;
  /** how many times each level was stepped down from */
  fails: number[];
  win: Win;
  quietUntil: number;
  lastChange: number;
  lastDown: number;
  calm: number;
  lateWins: number;
  /** the probe: 0 off, 1 the test second (the fire one level down), 2 the second after (restored) */
  probing: 0 | 1 | 2;
  probeLate: number;
  probeTestLate: number;
  /** the mean frame interval of the window that started the probe, and of its test second (ms) */
  probeDt: number;
  probeTestDt: number;
  nextProbe: number;
  probeWait: number;
  /** the costs of the last FIRE_OVERLOAD_N drawn frames */
  recent: number[];
  /** the last judged window: its duty (the share of the time the frames cost), late, slow and over shares, its cost and mean frame interval */
  last: { duty: number; late: number; slow: number; over: number; cost: number; dt: number } | null;
  did: "" | "down" | "up" | "probe" | "probe-no" | "overload";
};

const newWin = (t0: number): Win => ({ t0, n: 0, late: 0, slow: 0, over: 0, sumDt: 0, drawn: 0, costs: [] });

/** A slow frame: over FIRE_LATE_FACTOR frames of 60 Hz (25 ms), whatever the display. */
export const FIRE_SLOW_MS = FIRE_LATE_FACTOR * (1000 / 60);

/** A new governor at `level` (fireStartLevel), started at `t`. */
export function fireGovStart(level: number, t = 0, top: number = FIRE_TOP): FireGov {
  const max = Math.max(0, Math.floor(top));
  const at = Math.max(0, Math.min(max, Math.floor(Number.isFinite(level) ? level : max)));
  return {
    level: at,
    top: max,
    fails: Array.from({ length: max + 1 }, () => 0),
    win: newWin(t),
    quietUntil: t + FIRE_QUIET_MS,
    lastChange: t,
    lastDown: -Infinity,
    calm: 0,
    lateWins: 0,
    probing: 0,
    probeLate: 0,
    probeTestLate: 0,
    probeDt: 0,
    probeTestDt: 0,
    nextProbe: t,
    probeWait: FIRE_PROBE_WAIT_MS,
    recent: [],
    last: null,
    did: "",
  };
}

/** The loop started again (in view, the tab shown, a resize): the next FIRE_QUIET_MS are not judged; a probe ends. */
export function fireGovQuiet(g: FireGov, t: number): FireGov {
  return { ...g, quietUntil: Math.max(g.quietUntil, t + FIRE_QUIET_MS), win: newWin(t), recent: [], probing: 0, calm: 0, lateWins: 0, did: "" };
}

/** A window's cost per drawn frame: the mean with the highest tenth left out (a garbage collection or a page task). */
export function fireWindowCost(costs: readonly number[]): number {
  if (costs.length < 8) return 0;
  const s = [...costs].sort((a, b) => a - b);
  const keep = s.slice(0, Math.max(1, Math.ceil(s.length * 0.9)));
  return keep.reduce((a, b) => a + b, 0) / keep.length;
}

/** The level the fire is drawn at (buffer size, octaves, half rate): the governor's, or one down in the probe's test. */
export const fireDrawLevel = (g: FireGov): number => (g.probing === 1 ? Math.max(0, g.level - 1) : g.level);
/** Whether the fire draws every other drawn frame: level 0's half rate (and level 1's probe, which tests level 0). */
export const fireHalf = (g: FireGov): boolean => FIRE_LEVELS[fireDrawLevel(g)]?.half === true;

/**
 * One rAF frame into the governor: the new state (the same fields when nothing was decided; never mutated). `did`
 * says what this frame decided.
 */
export function fireGovFrame(g: FireGov, s: FireSample): FireGov {
  const Ij = fireJudgeInterval(s.I);
  const has = s.cost !== null && Number.isFinite(s.cost) && (s.cost as number) >= 0;
  const w = g.win;
  const win: Win = {
    t0: w.t0,
    n: w.n + (s.dt > 0 ? 1 : 0),
    late: w.late + (s.dt > FIRE_LATE_FACTOR * Ij ? 1 : 0),
    slow: w.slow + (s.dt > FIRE_SLOW_MS ? 1 : 0),
    over: w.over + (s.dt > FIRE_OVER_MS ? 1 : 0),
    sumDt: w.sumDt + (s.dt > 0 ? s.dt : 0),
    drawn: w.drawn + (s.drawn ? 1 : 0),
    costs: has ? [...w.costs, s.cost as number] : w.costs,
  };
  const down = (st: FireGov, did: FireGov["did"]): FireGov => {
    const fails = st.fails.slice();
    fails[st.level] = (fails[st.level] || 0) + 1;
    return {
      ...st,
      level: Math.max(0, st.level - 1),
      fails,
      win: newWin(s.t),
      quietUntil: s.t + FIRE_QUIET_MS,
      lastChange: s.t,
      lastDown: s.t,
      calm: 0,
      lateWins: 0,
      probing: 0,
      recent: [],
      did,
    };
  };
  // overload: three of the last four drawn frames over 33 ms, from FIRE_SETTLE_MS after a start or a change
  const settled = s.t - g.lastChange >= FIRE_SETTLE_MS;
  const recent = has && settled ? [...g.recent, s.cost as number].slice(-FIRE_OVERLOAD_N) : g.recent;
  if (recent.length >= FIRE_OVERLOAD_N && g.probing === 0 && g.level > 0) {
    const c = [...recent].sort((a, b) => a - b)[1];
    if (c > FIRE_OVERLOAD_MS) {
      const n = Math.max(1, win.n);
      return { ...down(g, "overload"), last: { duty: c / Ij, late: win.late / n, slow: win.slow / n, over: win.over / n, cost: c, dt: win.sumDt / n } };
    }
  }
  const span = s.t - win.t0;
  if (span < FIRE_WINDOW_MS || win.n < FIRE_WINDOW_FRAMES) return { ...g, win, recent, did: "" };
  const next: FireGov = { ...g, win: newWin(s.t), recent, did: "" };
  if (s.t < g.quietUntil) return next;
  const cost = fireWindowCost(win.costs);
  // judged as if drawn at most 60 times a second (a 120 Hz screen as a 60 Hz one)
  const draws = Math.min(win.drawn, (60 * span) / 1000);
  const duty = (cost * draws) / span;
  const n = Math.max(1, win.n);
  const late = win.late / n;
  const slow = win.slow / n;
  const over = win.over / n;
  const dt = win.sumDt / n;
  next.last = { duty, late, slow, over, cost, dt };
  // under 30 a second for a whole window: down, whatever the cost said (the GPU's time) and whatever the probe was doing
  if (g.level > 0 && (over >= FIRE_OVER_SHARE || (over >= FIRE_OVER_MEAN_SHARE && dt > FIRE_OVER_MS))) return { ...down(next, "overload"), last: next.last };
  if (g.probing === 1) return { ...next, probing: 2, probeTestLate: slow, probeTestDt: dt, did: "probe" };
  if (g.probing === 2) {
    const went = g.probeTestLate <= FIRE_PROBE_WENT * g.probeLate;
    const back = slow >= FIRE_PROBE_BACK * g.probeLate && slow - g.probeTestLate >= FIRE_PROBE_GAP;
    const strong = g.probeTestLate <= FIRE_PROBE_STRONG * g.probeLate && slow >= FIRE_PROBE_LATE && slow > g.probeTestLate;
    const faster = g.probeDt > 0 && g.probeTestDt <= (1 - FIRE_PROBE_FASTER) * g.probeDt && dt >= (1 + FIRE_PROBE_SLOWER) * g.probeTestDt;
    if ((went && back) || strong || faster) {
      if (g.level > 0) return { ...down(next, "down"), last: next.last, probeWait: FIRE_PROBE_WAIT_MS };
    }
    const wait = Math.min(120000, g.probeWait * 2);
    return { ...next, probing: 0, lateWins: 0, probeWait: wait, nextProbe: s.t + wait, did: "probe-no" };
  }
  if (g.level > 0 && duty > FIRE_DOWN) return { ...down(next, "down"), last: next.last };
  // slow with a small cost: test it (no step up meanwhile)
  if (g.level > 0 && slow >= FIRE_PROBE_LATE) {
    const lateWins = g.lateWins + 1;
    if (lateWins >= 2 && s.t >= g.nextProbe) return { ...next, lateWins: 0, calm: 0, probing: 1, probeLate: slow, probeDt: dt, did: "probe" };
    return { ...next, lateWins, calm: 0 };
  }
  // never up while the frames are slow (at level 0 no probe runs), except where the display itself is that slow (30 Hz,
  // its frames at 33.3 ms, under FIRE_OVER_MS; a GPU bound 20 a second also reads as a 30 Hz display, and is over it)
  const calmNow =
    duty < FIRE_CALM && late < FIRE_CALM_LATE && over < FIRE_PROBE_LATE && (slow < FIRE_PROBE_LATE || Ij >= FIRE_SLOW_MS);
  const calm = calmNow ? g.calm + 1 : 0;
  const to = g.level + 1;
  if (calm >= FIRE_UP_WINDOWS && to <= g.top && s.t - g.lastDown >= FIRE_UP_WAIT_MS && (g.fails[to] || 0) < FIRE_FAIL_MAX) {
    return { ...next, level: to, calm: 0, lateWins: 0, quietUntil: s.t + FIRE_QUIET_MS, lastChange: s.t, recent: [], did: "up" };
  }
  return { ...next, calm, lateWins: 0 };
}

// ---------- the fire's numbers ----------

/** The burn rate (τ a block) at which the flames stand at their resting height. */
export const FIRE_RATE_UNIT = 0.14;
/** The flames' height envelope for a burn rate (τ a block): rate / 0.14, at least 0.6 and at most 1.4. */
export function fireHeat(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return 1;
  return Math.min(1.4, Math.max(0.6, rate / FIRE_RATE_UNIT));
}

/** A block's burn over the usual block's (its step over the rate), 0 when either is not a real positive number. */
export function flareRatio(step: number, rate: number): number {
  if (!Number.isFinite(step) || !Number.isFinite(rate) || rate <= 0 || step <= 0) return 0;
  return step / rate;
}
/** The flare's strength for a block: 0.75 + 0.5 × step / rate, at most 1.25. */
export function flareAmount(step: number, rate: number): number {
  return Math.min(1.25, 0.75 + 0.5 * flareRatio(step, rate));
}
/** The flare's x (0 to 1 across the fire) for a random `u` (0 to 1): 0.32 to 0.68. */
export function flareX(u: number): number {
  return 0.32 + 0.36 * Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0.5));
}
/** The flare decays with this time constant (s). */
export const FLARE_DECAY_S = 0.85;
export function flareDecay(f: number, dt: number): number {
  const v = f * Math.exp(-Math.max(0, dt) / FLARE_DECAY_S);
  return v < 0.002 ? 0 : v;
}
/**
 * A block's burst: 54 sparks on a phone or 110 on a desktop, times step / rate held to 0.6 to 2; half at levels 0 and 1
 * (a slow device: rasterising the burst cost one to three long frames a block under software GL, Dec 18 review).
 */
export function burstCount(step: number, rate: number, phone: boolean, level: number = FIRE_TOP): number {
  const k = Math.min(2, Math.max(0.6, flareRatio(step, rate)));
  return Math.round((phone ? 54 : 110) * k * (level <= 1 ? 0.5 : 1));
}
/** No burst (the flare's glow only) while the governor tests a level, or while the last window had this slow share or more. */
export const BURST_SKIP_SLOW = 0.3;
export function burstSkip(g: Pick<FireGov, "probing" | "last">): boolean {
  return g.probing !== 0 || (g.last !== null && g.last.slow >= BURST_SKIP_SLOW);
}
/** The burst's speed factor: step / rate held to 0.6 to 1.6. */
export function burstPower(step: number, rate: number): number {
  return Math.min(1.6, Math.max(0.6, flareRatio(step, rate)));
}
/** The most sparks and embers alive at once: 170 on a phone or 340 on a desktop, times the level's budget. */
export function sparkCap(phone: boolean, level: number): number {
  const L = FIRE_LEVELS[Math.max(0, Math.min(FIRE_TOP, level))];
  return Math.round((phone ? 170 : 340) * L.budget);
}
/** Ambient embers a second: 11 on a phone or 24 on a desktop, times the heat and the level's budget. */
export function emberRate(phone: boolean, heat: number, level: number): number {
  const L = FIRE_LEVELS[Math.max(0, Math.min(FIRE_TOP, level))];
  return (phone ? 11 : 24) * (Number.isFinite(heat) ? heat : 1) * L.budget;
}
/** The embers canvas's pixels per CSS px: the screen's, at most 2, times 0.75 below level 2. */
export function emberDpr(dpr: number, level: number): number {
  const d = Math.min(2, Math.max(1, Number.isFinite(dpr) && dpr > 0 ? dpr : 1));
  return level < 2 ? d * 0.75 : d;
}

/**
 * Reduced motion (the media query and its change listener): one still frame, the WebGL fire at time 7.3 s and the
 * current heat, or the fallback after 70 steps of its simulation; then nothing moves. No embers, no sparks, no flare.
 */
export const FIRE_STILL = { t: 7.3, fallbackSteps: 70, embers: false, sparks: false, flare: false } as const;

/**
 * A block, staggered over frames (Ember's lesson: one frame that did everything took 33 ms): frame 0 the canvas flare
 * only; frame 1 the hero (the number's roll and flash, the +τ chip, the pill's block); frame 2 on, transforms and
 * opacity only (the ledger row, the fuse, today's coal); the other tiles when idle. FireField's flareBlock runs these.
 */
export const FLARE_STAGES = { flare: 0, hero: 1, panels: 2, rest: 3 } as const;

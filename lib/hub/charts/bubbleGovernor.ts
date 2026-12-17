// The Bubbles loop's timing and its quality governor (Dec 16, 2026, Jesus on an iPhone 17 Pro Max: "The bubbles are
// quite laggy on mobile"). Pure: no DOM, no clock; the engine (charts/bubbleDraw.ts) measures on the device and hands
// the numbers in. Three parts:
// - frameInterval: the display's frame interval from the last rAF deltas (60 Hz in Safari by default, 30 Hz in Low
//   Power Mode, 120 Hz on a ProMotion screen with Safari's flag off), snapped when close.
// - stepPlan: one frame's physics time, the rAF delta snapped to a whole number of display frames (WebKit's rAF
//   timestamps are floored to 1 ms and jitter; fixed 1/120 s steps with a carried remainder gave a 60 Hz frame 1 or 3
//   steps instead of 2 on 1% to 41% of frames, a fling moving 5 or 15 px instead of 10), split into equal steps no
//   longer than H_STEP.
// - the governor: the quality tier the field draws at. Every frame is drawn at the screen's own resolution (devicePixelRatio,
//   at most 3) while anything moves; a calm drift draws at most about 60 times a second (every frame at 60 Hz, every
//   second frame at 120 Hz). A tier lower trades resolution first, then the calm drift's cadence (never under about 30
//   draws a second), only when the field's own cost on this device is what makes frames late. It never steps down on
//   the frame rate alone (Safari's 60 Hz, Low Power Mode's 30 Hz, ProMotion's 120 Hz, the rest of the page's work): the
//   cost it reads is the loop's own work plus the rendering that follows its draw, and lateness with a small cost is
//   tested (the cadence halved for a second, then restored: the lateness must go and come back) before it is blamed.
//   After a slowdown it comes back to full rate, and to the best tier when the device can hold it: a step up, 8 s or
//   more after the last step down and four calm windows later, goes to the better tier only when that tier would stay
//   under the bar that steps down even if all of its cost grew with the pixels and the draws (Dec 16, 2026 review: a
//   short slowdown left a phone at half rate for good). A window is judged as if drawn at most 60 times a second, so a
//   120 Hz screen is judged as a 60 Hz one whatever moves; and a cost sample whose MessageChannel ping came after the
//   next frame's loop counts the loop's own work only (pingCost). A half-rate tier is kept only while a drag at every
//   frame would fit too (GESTURE_DUTY), and a desktop's first frames after a start are not overload evidence (Dec 17,
//   2026 review).
import { H_STEP } from "./bubbles.ts";

/** The display intervals the estimate snaps to (ms): 120, 60 and 30 Hz. */
export const DISPLAY_MS = [1000 / 120, 1000 / 60, 1000 / 30] as const;
/** The longest physics time one frame may run (s): a frame after a stall catches up at most this much. */
export const MAX_FRAME_S = 1 / 15;
/** Visible motion is never drawn less often than this (ms between draws): about 30 a second. */
export const MIN_DRAW_GAP_MS = 1000 / 30 + 0.5;
/**
 * A calm field at a full tier draws at most this often (ms between draws): about 60 a second, every frame at 60 Hz and
 * every second frame at 120 Hz. A drift of 3 to 40 px a second moves under 0.7 px a draw at 60 a second, and the
 * governor judges a 120 Hz screen as it judges a 60 Hz one (Dec 16, 2026 review: at 120 Hz a 4 ms frame read as a
 * half-busy main thread, and the field lost resolution on a fast phone). A drag, a fling, easing and fading draw every
 * frame.
 */
export const FULL_DRAW_GAP_MS = 1000 / 60 + 0.5;

const median = (a: readonly number[]): number => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * The display's frame interval (ms): the median of the recent rAF deltas (a stall or a 0 left out), snapped to 120, 60
 * or 30 Hz when within 10% of one, and never longer than 30 Hz: no screen is slower, so longer deltas are the page's
 * own slow frames (a slow phone's 40 ms frames at 60 Hz are not a 25 Hz screen). `fallback` (60 Hz) until there are 4.
 */
export function frameInterval(deltas: readonly number[], fallback = 1000 / 60): number {
  const d = deltas.filter((x) => x >= 2 && x <= 250);
  if (d.length < 4) return fallback;
  const m = median(d);
  for (const I of DISPLAY_MS) if (Math.abs(m - I) <= 0.1 * I) return I;
  return Math.min(m, 1000 / 30);
}

/**
 * One frame's physics: the rAF delta (ms) snapped to the nearest whole number of display frames `I` when within 30% of
 * one (a 15.2 or 18.1 ms delta at 60 Hz is one frame, 16.67 ms; a 50 ms stall is three), at most MAX_FRAME_S, then
 * `n` equal steps of `h` s, none longer than `hMax`. Every frame moves the field (n is at least 1), by the same amount
 * for the same display time.
 */
export function stepPlan(dtMs: number, I: number, hMax: number = H_STEP): { dt: number; n: number; h: number } {
  let d = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : I;
  const k = Math.round(d / I);
  if (k >= 1 && Math.abs(d - k * I) < 0.3 * I) d = k * I;
  const dt = Math.min(d / 1000, MAX_FRAME_S);
  const n = Math.max(1, Math.ceil(dt / hMax - 1e-6));
  return { dt, n, h: dt / n };
}

/** A quality tier: the canvas's pixels per CSS px, and whether a calm field draws at half the display rate. */
export type GovTier = { dpr: number; half: boolean };

/**
 * The tiers for a screen, best first: its own devicePixelRatio (at most 3), then 2, then a calm field at half rate
 * (a drag, a fling, a bump, easing and fading always draw every frame), then 1.5 and 1. A tier that would be the same as
 * the one before it (a DPR 2 screen has no "2 after 3") is left out.
 */
export function govTiers(deviceDpr: number): GovTier[] {
  const top = Math.min(3, Math.max(1, Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1));
  const all: GovTier[] = [
    { dpr: top, half: false },
    { dpr: Math.min(top, 2), half: false },
    { dpr: Math.min(top, 2), half: true },
    { dpr: Math.min(top, 1.5), half: true },
    { dpr: 1, half: true },
  ];
  return all.filter((t, i) => i === 0 || t.dpr !== all[i - 1].dpr || t.half !== all[i - 1].half);
}

/**
 * How often a frame draws at a tier (every `n`th rAF frame): 1 while anything is fast, held, easing or new. A calm field
 * draws at most about 60 times a second at a full tier (FULL_DRAW_GAP_MS: every frame at 60 Hz, every 2nd at 120 Hz) and
 * about 30 at a half tier (MIN_DRAW_GAP_MS: every 2nd at 60 Hz, every 4th at 120 Hz); every frame at 30 Hz.
 */
export function drawEvery(tier: GovTier, I: number, calm: boolean): number {
  if (!calm || !(I > 0)) return 1;
  return Math.max(1, Math.floor((tier.half ? MIN_DRAW_GAP_MS : FULL_DRAW_GAP_MS) / I));
}

/** A learned tier gives up one step for each this long (ms) since a field last ran at it. */
export const LEARN_DECAY_MS = 30000;

/**
 * The tier a new field starts at (the other heatmap, or this one switched again): the tier the last field ran at,
 * one better for each LEARN_DECAY_MS since it last did. A slow phone switching fields starts where it fits (no run of
 * long frames at full resolution); a fast one that was slowed for a moment is back at the best tier within a minute,
 * and its own governor recovers sooner (Dec 16, 2026 review: one misjudged tier lasted the page's life).
 */
export function learnedStart(tier: number, at: number, now: number): number {
  if (!(tier > 0) || !Number.isFinite(at)) return 0;
  return Math.max(0, Math.floor(tier) - Math.floor(Math.max(0, now - at) / LEARN_DECAY_MS));
}

/** What one rAF frame tells the governor. */
export type GovSample = {
  /** the frame's timestamp, ms */
  t: number;
  /** ms since the frame before (0 for the first after a start) */
  dt: number;
  /** the display interval now (frameInterval), ms */
  I: number;
  /**
   * the cost of the last drawn frame whose cost is known, ms: the loop's own work (physics and draw) plus the rendering
   * that followed it, up to the next task, less the time it spent building sprites (paid once); null when there is
   * none new (a frame that sized the canvas is not counted)
   */
  cost: number | null;
  /** whether this frame drew */
  drawn: boolean;
  /** a finger or the mouse is on a bubble: no tier change while it is */
  gesture: boolean;
};

type Win = { t0: number; n: number; late: number; drawn: number; costs: number[]; gesture: boolean };

export type GovState = {
  /** the tier index (0 the best) and how many there are */
  tier: number;
  tiers: number;
  /** the probe: 0 off, 1 the test second (a calm field drawn at half rate), 2 the second after (restored) */
  probing: 0 | 1 | 2;
  probeLate: number;
  probeTestLate: number;
  nextProbe: number;
  probeWait: number;
  /** windows before this time are not judged (after a start, a resize, a tier change) */
  quietUntil: number;
  /** the last tier change (overload evidence waits OVERLOAD_SETTLE_MS after it; none at a start) */
  lastChange: number;
  /** the last step down (or a start below the best tier): a step up waits upWait after it */
  lastDown: number;
  lastUp: number;
  /** how long after a step down a step up is first tried (doubles on each bounce) */
  upWait: number;
  bounces: number;
  /** three bounces: no more steps up this session */
  locked: boolean;
  okWins: number;
  lateWins: number;
  win: Win;
  /** the costs of the last OVERLOAD_N drawn frames (any time but a gesture): the overload check */
  recent: number[];
  /** the last judged window: its duty (the share of time the field's frames cost), late share and median cost */
  last: { duty: number; late: number; cost: number } | null;
  /** what the last window decided (for the stats readout) */
  did: "" | "down" | "up" | "probe" | "probe-no" | "overload";
};

/** Windows are judged every second (and at least 12 frames: a slow device's frames are long). */
export const GOV_WINDOW_MS = 1000;
/** A start, a resize or a tier change is not judged for this long (ms): sprites rebuild, caches warm. */
export const GOV_QUIET_MS = 1500;
/** Step down when the field's frames take more than this share of the time... */
export const DOWN_DUTY = 0.75;
/** ...or more than this share while 10% or more of the frames are late. */
export const DOWN_DUTY_LATE = 0.45;
export const LATE_SHARE = 0.1;
/** A frame is late when its delta is over 1.5 display intervals. */
export const LATE_FACTOR = 1.5;
/** A probe starts after two windows in a row with this share late and a small cost. */
export const PROBE_LATE = 0.15;
/**
 * A step up: four calm windows in a row (at most 3% late) whose duty at the better tier, projected as if all of the
 * cost grew with the canvas's pixels and the draws, stays under DOWN_DUTY (so the step cannot meet the bar that steps
 * down; a page whose frames then go late steps back, a bounce). Up to two tiers at once when both fit; the first try
 * UP_WAIT_MS after a step down, the next ones as soon as the windows after the last step are calm.
 */
export const UP_WINDOWS = 4;
export const UP_LATE = 0.03;
export const UP_WAIT_MS = 8000;
/**
 * A window is judged as if the field drew at most this many times a second: its duty is the cost of that many draws
 * (Dec 16, 2026 verify: at 120 Hz a fling, or the easing after a live update or a switch, draws every frame, 120 a
 * second, and a mid-range 120 Hz phone stepped to DPR 2 on its first fling and stayed; a calm drift draws at most 60).
 * At 60 and 30 Hz no window draws more, so nothing changes there. A frame that is late is still late.
 */
export const JUDGE_DRAWS = 60;
/**
 * A half-rate tier saves only the calm drift's draws: a drag, a fling or easing draws every frame at any tier. So a
 * half-rate tier whose drawn frame, at every frame (at most JUDGE_DRAWS a second), would take more than this share of
 * the time steps down, and a step up goes to a half-rate tier only when it would stay under it (Dec 17, 2026 review:
 * at DPR 2 half rate an 18 ms frame passed as a calm drift, duty 0.56, and a drag then drew 47 times a second where the
 * baseline drew 59). Full-rate tiers are already judged at every frame's cost. At 30 Hz the drag draws what the calm
 * drift draws, so nothing changes there.
 */
export const GESTURE_DUTY = 0.9;
/** A step down within this long after a step up is a bounce. */
export const BOUNCE_MS = 20000;
/**
 * Overload: when three of the last OVERLOAD_N drawn frames cost over OVERLOAD_MS (the field cannot draw even 30 times a
 * second, whatever the display), it steps down at once, even in the quiet time, by as many resolution tiers as that
 * cost needs (at most 2, aiming at OVERLOAD_GOAL_MS), without waiting for windows. The cost judged is the second
 * cheapest of the last four drawn frames, so three of them must be long: a slow phone that starts at full resolution
 * leaves it within a few frames, and two stalls in a row (a live update) are not an overload. A fast phone's frames
 * cost 1 to 3 ms.
 */
export const OVERLOAD_N = 4;
export const OVERLOAD_MS = 1000 / 30;
/** Frames this soon after a start or a change are not overload evidence: the canvas was resized, sprites rebuilt. */
export const OVERLOAD_SETTLE_MS = 500;
/** An overloaded field's next tier aims at a frame and a half at 60 Hz (or 1.5 intervals when faster). */
export const OVERLOAD_GOAL_MS = 25;

const newWin = (t0: number): Win => ({ t0, n: 0, late: 0, drawn: 0, costs: [], gesture: false });

/**
 * A new field's governor, at `tier` (a learned one, learnedStart) or the best. `settle`: its first OVERLOAD_SETTLE_MS
 * are not overload evidence, as after a tier change. The engine sets it on a desktop (a fine pointer), whose first
 * frames build and upload every sprite and, without canvas acceleration, pay for it on the main thread (Dec 17, 2026
 * review: a DSF 2 desktop dropped two tiers at the switch on those frames, then bounced down to DPR 1); a phone keeps
 * the immediate exit (a slow phone leaves full resolution within a few frames).
 */
export function govStart(tiers: number, t = 0, tier = 0, settle = false): GovState {
  const n = Math.max(1, tiers);
  const at = Math.max(0, Math.min(n - 1, Math.floor(Number.isFinite(tier) ? tier : 0)));
  return {
    tier: at,
    tiers: n,
    probing: 0,
    probeLate: 0,
    probeTestLate: 0,
    nextProbe: t,
    probeWait: 10000,
    quietUntil: t + GOV_QUIET_MS,
    lastChange: settle ? t : -Infinity,
    lastDown: at > 0 ? t : -Infinity,
    lastUp: -Infinity,
    upWait: UP_WAIT_MS,
    bounces: 0,
    locked: false,
    okWins: 0,
    lateWins: 0,
    win: newWin(t),
    recent: [],
    last: null,
    did: "",
  };
}

/**
 * A drawn frame's cost from its MessageChannel ping, posted at the end of the frame's loop (the message arrives once the
 * browser has rendered the frame): the loop's own `work` (ms), plus the time from the end of the frame's last loop
 * callback (the other field's, when it ran after this one's) to the message at `now`. A message that arrives after the
 * next frame's loop has run (`lastLoop.ts` is no longer the ping's frame `pingTs`) also timed the wait for that frame, a
 * frame interval or more that is not this frame's rendering: the cost is then the loop's own work only, as where there
 * is no MessageChannel (Dec 16, 2026 verify: a browser that delivered every ping late would read each frame as a frame
 * or more, a duty near 1, and a fast iPhone would step down).
 */
export function pingCost(work: number, pingAt: number, pingTs: number, now: number, lastLoop: { ts: number; end: number }): number {
  const own = Math.max(0, work);
  if (lastLoop.ts !== pingTs) return own;
  return own + Math.max(0, now - Math.max(pingAt, lastLoop.end));
}

/** The loop started again (in view, the tab shown, a resize): the next GOV_QUIET_MS are not judged, a probe ends. */
export function govQuiet(s: GovState, t: number): GovState {
  return { ...s, quietUntil: Math.max(s.quietUntil, t + GOV_QUIET_MS), win: newWin(t), recent: [], probing: 0, okWins: 0, lateWins: 0, did: "" };
}

/**
 * The cost ratio of moving one tier up from `tier` at the display interval `I`: the canvas's pixels by the square of
 * the resolution change, times the calm field's draws (2 from half to full rate at 60 or 120 Hz, 1 at 30 Hz, where
 * both draw every frame).
 */
export function upCost(tiers: readonly GovTier[], tier: number, I: number = 1000 / 60): number {
  const a = tiers[tier];
  const b = tiers[tier - 1];
  if (!a || !b) return Infinity;
  const px = (b.dpr / a.dpr) ** 2;
  return px * (drawEvery(a, I, true) / drawEvery(b, I, true));
}

/**
 * The tier an overloaded field goes to: the first below `tier` (at most 2 below) whose resolution would bring a drawn
 * frame's `cost` under 1.5 display intervals (at most OVERLOAD_GOAL_MS), the canvas's pixels scaling it (a half-rate
 * tier does not make one frame cheaper); the lowest of those 2 when none would.
 */
export function overloadTier(tiers: readonly GovTier[] | undefined, tier: number, max: number, cost: number, I: number): number {
  const last = Math.min(max, tier + 2);
  const goal = Math.min(1.5 * I, OVERLOAD_GOAL_MS);
  for (let j = tier + 1; j <= last; j++) {
    const px = tiers && tiers[j] && tiers[tier] ? (tiers[j].dpr / tiers[tier].dpr) ** 2 : 1 / 2.25 ** (j - tier);
    if (cost * px <= goal) return j;
  }
  return last;
}

/**
 * One rAF frame into the governor: returns the new state (the same object when nothing was decided and the window goes
 * on; never mutated). Overload first (three of the last OVERLOAD_N drawn frames, from OVERLOAD_SETTLE_MS after the start
 * or the last change, cost over OVERLOAD_MS: down at once, overloadTier). A window closes after GOV_WINDOW_MS and 12 frames, and is judged unless it is in the quiet time
 * or had a gesture:
 * - duty: the median drawn frame's cost times the draws (at most JUDGE_DRAWS a second), over the window's time; late:
 *   deltas over LATE_FACTOR × I;
 * - down a tier when duty > DOWN_DUTY, or duty > DOWN_DUTY_LATE with LATE_SHARE or more late, or at a half-rate tier
 *   when a drag at every frame (the median cost at most JUDGE_DRAWS times a second) would be over GESTURE_DUTY;
 * - lateness with a small duty (two windows of PROBE_LATE or more): the probe; a step down only when halving the calm
 *   cadence halved the lateness and restoring it brought it back. Not at 30 Hz or under, where halving would draw
 *   under 30 a second;
 * - up one tier, or two when both fit, after UP_WINDOWS calm windows whose duty times upCost stays under DOWN_DUTY (and,
 *   to a half-rate tier, whose drag stays under GESTURE_DUTY with the cost grown by the pixels), and upWait after the
 *   last step down; a step down within BOUNCE_MS of a step up doubles upWait; three bounces end the
 *   steps up.
 */
export function govFrame(s: GovState, f: GovSample, tierList?: readonly GovTier[]): GovState {
  const w = s.win;
  const late = f.dt > 0 && f.dt > LATE_FACTOR * f.I ? 1 : 0;
  const has = f.cost !== null && Number.isFinite(f.cost) && f.cost >= 0;
  const win: Win = {
    t0: w.t0,
    n: w.n + (f.dt > 0 ? 1 : 0),
    late: w.late + late,
    drawn: w.drawn + (f.drawn ? 1 : 0),
    costs: has ? [...w.costs, f.cost as number] : w.costs,
    gesture: w.gesture || f.gesture,
  };
  const max = s.tiers - 1;
  // overload: every drawn frame a long one; down at once (never during a gesture or a probe). From the first frames of
  // a start (a slow phone leaves full resolution before it has built every sprite at it), and OVERLOAD_SETTLE_MS after
  // a tier change
  const settled = f.t - s.lastChange >= OVERLOAD_SETTLE_MS;
  const recent = f.gesture ? [] : has && settled ? [...s.recent, f.cost as number].slice(-OVERLOAD_N) : s.recent;
  if (recent.length >= OVERLOAD_N && s.probing === 0 && s.tier < max) {
    // the second cheapest of the four: three long frames, so two stalls in a row (a live update) are not an overload
    const c = [...recent].sort((a, b) => a - b)[1];
    if (c > OVERLOAD_MS) {
      const bounced = f.t - s.lastUp < BOUNCE_MS;
      const bounces = s.bounces + (bounced ? 1 : 0);
      return {
        ...s,
        tier: overloadTier(tierList, s.tier, max, c, f.I),
        quietUntil: f.t + GOV_QUIET_MS,
        lastChange: f.t,
        lastDown: f.t,
        win: newWin(f.t),
        recent: [],
        okWins: 0,
        lateWins: 0,
        upWait: bounced ? Math.min(64000, s.upWait * 2) : s.upWait,
        bounces,
        locked: s.locked || bounces >= 3,
        last: { duty: (c * win.drawn) / Math.max(1, f.t - win.t0), late: win.late / Math.max(1, win.n), cost: c },
        did: "overload",
      };
    }
  }
  const span = f.t - win.t0;
  if (span < GOV_WINDOW_MS || win.n < 12) return { ...s, win, recent, did: "" };
  const next = { ...s, win: newWin(f.t), recent, did: "" as GovState["did"] };
  if (f.t < s.quietUntil) return next;
  if (win.gesture || f.gesture) return { ...next, probing: 0, okWins: 0 };
  const cost = win.costs.length >= 8 ? median(win.costs) : 0;
  // judged as if drawn at most JUDGE_DRAWS times a second (a 120 Hz screen as a 60 Hz one, whatever moves)
  const duty = (cost * Math.min(win.drawn, (JUDGE_DRAWS * span) / 1000)) / span;
  const lateShare = win.late / Math.max(1, win.n);
  next.last = { duty, late: lateShare, cost };
  // a drag at a tier draws every frame (at most JUDGE_DRAWS a second): its duty at the median drawn frame's cost
  const perS = Math.min(JUDGE_DRAWS, 1000 / f.I);
  const halfNow = !!(tierList && tierList[s.tier] && tierList[s.tier].half);
  const down = (st: GovState): GovState => {
    const bounced = f.t - st.lastUp < BOUNCE_MS;
    const bounces = st.bounces + (bounced ? 1 : 0);
    return {
      ...st,
      tier: Math.min(max, st.tier + 1),
      quietUntil: f.t + GOV_QUIET_MS,
      lastChange: f.t,
      lastDown: f.t,
      recent: [],
      okWins: 0,
      lateWins: 0,
      probing: 0,
      upWait: bounced ? Math.min(64000, st.upWait * 2) : st.upWait,
      bounces,
      locked: st.locked || bounces >= 3,
      did: "down",
    };
  };
  // the probe's two seconds
  if (s.probing === 1) return { ...next, probing: 2, probeTestLate: lateShare };
  if (s.probing === 2) {
    const went = s.probeTestLate <= 0.5 * s.probeLate;
    const back = lateShare >= 0.6 * s.probeLate;
    if (went && back && s.tier < max) return down({ ...next, probeWait: 10000 });
    const wait = Math.min(120000, s.probeWait * 2);
    return { ...next, probing: 0, lateWins: 0, probeWait: wait, nextProbe: f.t + wait, did: "probe-no" };
  }
  if (s.tier < max && (duty > DOWN_DUTY || (duty > DOWN_DUTY_LATE && lateShare >= LATE_SHARE) || (halfNow && (cost * perS) / 1000 > GESTURE_DUTY))) return down(next);
  if (s.tier < max && lateShare >= PROBE_LATE && f.I < 25) {
    const lateWins = s.lateWins + 1;
    if (lateWins >= 2 && f.t >= s.nextProbe) return { ...next, lateWins: 0, okWins: 0, probing: 1, probeLate: lateShare, did: "probe" };
    return { ...next, lateWins, okWins: 0 };
  }
  // up: the best of the next two tiers whose duty, projected with every ms growing with the pixels and the draws, stays
  // under the bar that steps down; a half-rate one also with a drag at every frame under GESTURE_DUTY
  let to = s.tier;
  let proj = duty;
  let frameCost = cost;
  for (let j = s.tier - 1; j >= Math.max(0, s.tier - 2); j--) {
    proj *= tierList ? upCost(tierList, j + 1, f.I) : 2.25;
    frameCost *= tierList ? (tierList[j].dpr / tierList[j + 1].dpr) ** 2 : 2.25;
    if (!(proj < DOWN_DUTY)) break;
    if (tierList && tierList[j].half && !((frameCost * perS) / 1000 < GESTURE_DUTY)) break;
    to = j;
  }
  const ok = to < s.tier && !s.locked && lateShare <= UP_LATE;
  const okWins = ok ? s.okWins + 1 : 0;
  if (ok && okWins >= UP_WINDOWS && f.t - s.lastDown >= s.upWait) {
    return { ...next, tier: to, quietUntil: f.t + GOV_QUIET_MS, lastChange: f.t, lastUp: f.t, recent: [], okWins: 0, lateWins: 0, did: "up" };
  }
  return { ...next, okWins, lateWins: 0 };
}

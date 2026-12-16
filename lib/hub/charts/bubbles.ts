// The heatmaps' Bubbles view (Jesus, Dec 16, 2026: "make it into one of those bubblemaps with the bubbles moving, you
// can move them around", "Like this one", banterbubbles.com): the same tiles as the treemap (the same data, window and
// colour step), drawn as circles whose AREA follows the size of the move in the window, that drift, bump into each
// other and can be dragged and flung. This module is the pure part, in model units (CSS px of the field): which tiles
// become bubbles and how big, where they start, one physics step, picking, the fling, the label lines that fit a
// circle and the summary sentence. No DOM, no React, no clock and no Math.random: every seed comes from the keys, so
// the same data gives the same field. The canvas, the loop and the pointer handling are charts/bubbleDraw.ts.
// Prototyped on the fixtures in the design (DESIGN.md sections 5 to 7); tests/hub-heatmap-bubbles.test.mjs pins it.
import { GAP, SMALL, changeTexts, fitLabel, heatStep, labelWidth, type HeatSteps, type HeatTile } from "./heatmap.ts";
import { direction, signedPct } from "../format.ts";
import type { BubbleTier } from "./bubbleView.ts";

// ---------- seeds

/** FNV-1a, 32 bit: a key's seed. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** mulberry32: a small seeded generator in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- which bubbles, how big

/**
 * A move's weight: the square root of its absolute size in percent at the one decimal its label shows (shownChange),
 * so a bubble's radius k·w gives an area proportional to the move; 0 for no reading or a move that reads 0.0%.
 */
export function moveWeight(change: number | null | undefined): number {
  if (typeof change !== "number" || !Number.isFinite(change)) return 0;
  return Math.sqrt(Number((Math.abs(change) * 100).toFixed(1)));
}

/**
 * The bubbles: the `n` largest tiles by the tiles' own size (24H volume or open interest; market cap), ties in input
 * order. A tile with no reading for the window is left out (its area would be a move it does not have, and the field
 * never shows n/a); a "new" subnet (its `text`) stays, at the floor. Never an Other: bubbles never merge (the table
 * holds the rest).
 */
export function bubbleSet(tiles: HeatTile[], n: number): HeatTile[] {
  const ok = tiles
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => Number.isFinite(t.size) && t.size > 0 && ((typeof t.change === "number" && Number.isFinite(t.change)) || !!t.text));
  ok.sort((a, b) => b.t.size - a.t.size || a.i - b.i);
  return ok.slice(0, Math.max(0, n)).map(({ t }) => t);
}

/** A bubble's radius: k times its weight, held between the tier's floor and cap. */
export function bubbleRadius(weight: number, k: number, tier: Pick<BubbleTier, "rMin" | "rMax">): number {
  const r = weight > 0 && Number.isFinite(k) ? k * weight : 0;
  return Math.min(tier.rMax, Math.max(tier.rMin, r));
}

/** The largest scale solveScale returns: every bubble with a move at the cap. */
export const K_MAX = 1e9;

/** The circles' total area at a scale. */
export function bubbleArea(weights: number[], k: number, tier: Pick<BubbleTier, "rMin" | "rMax">): number {
  let s = 0;
  for (const w of weights) {
    const r = bubbleRadius(w, k, tier);
    s += Math.PI * r * r;
  }
  return s;
}

/** The area the bubbles fill: the tier's share of the field, less the ad's circle (it is never sized as a move). */
export function fillTarget(tier: Pick<BubbleTier, "fill">, W: number, H: number, adArea = 0): number {
  return Math.max(0, tier.fill * W * H - adArea);
}

/**
 * The scale k (radius per unit of weight) whose circles fill the tier's share of the field: bisection, 50 steps. 0 when
 * the bubbles at the floor already fill it; K_MAX when even every move at the cap cannot.
 */
export function solveScale(weights: number[], tier: Pick<BubbleTier, "rMin" | "rMax" | "fill">, W: number, H: number, adArea = 0): number {
  const target = fillTarget(tier, W, H, adArea);
  if (!weights.length || bubbleArea(weights, 0, tier) >= target) return 0;
  if (bubbleArea(weights, K_MAX, tier) <= target) return K_MAX;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 80 && bubbleArea(weights, hi, tier) < target; i++) hi *= 2;
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    if (bubbleArea(weights, m, tier) < target) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** A held scale is kept across live prices while the circles fill this share of the target; outside it, solved again. */
export const HOLD_BAND = [0.8, 1.15] as const;

// ---------- where they start

/**
 * The bubbles' first places: a jittered grid (the largest bubbles in shuffled cells), the radii grown from 0.6 to 1
 * over the first 60 rounds while overlapping pairs are pushed apart (by mass, r²) and held inside the walls, until the
 * worst overlap is under 0.25 px (at most 500 rounds). Seeded by `seed` and the keys: the same data at the same size
 * gives the same field.
 */
export function seedPack(radii: number[], keys: string[], W: number, H: number, seed = ""): { x: number; y: number }[] {
  const n = radii.length;
  const rnd = rng(hash(`${seed}|${W}x${H}|${keys.join(",")}`));
  const cols = Math.max(1, Math.round(Math.sqrt((n * W) / H)));
  const rows = Math.max(1, Math.ceil(n / cols));
  const cells = Array.from({ length: rows * cols }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const order = radii.map((_, i) => i).sort((a, b) => radii[b] - radii[a] || (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : 0));
  const x = new Array<number>(n).fill(0);
  const y = new Array<number>(n).fill(0);
  order.forEach((i, o) => {
    const c = cells[o];
    x[i] = ((c % cols) + 0.25 + 0.5 * rnd()) * (W / cols);
    y[i] = (Math.floor(c / cols) + 0.25 + 0.5 * rnd()) * (H / rows);
  });
  for (let it = 0; it < 500; it++) {
    const s = Math.min(1, 0.6 + (0.4 * it) / 60);
    let worst = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = x[j] - x[i];
        let dy = y[j] - y[i];
        let d = Math.hypot(dx, dy);
        const min = (radii[i] + radii[j]) * s + 2;
        if (d >= min) continue;
        if (d < 1e-6) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const o = min - d;
        if (o > worst) worst = o;
        const mi = radii[i] * radii[i];
        const mj = radii[j] * radii[j];
        const wi = mj / (mi + mj || 1);
        const wj = mi / (mi + mj || 1);
        const k = (0.8 * o) / d;
        x[i] -= dx * k * wi;
        y[i] -= dy * k * wi;
        x[j] += dx * k * wj;
        y[j] += dy * k * wj;
      }
    }
    for (let i = 0; i < n; i++) {
      const r = Math.min(radii[i] * s, W / 2, H / 2);
      x[i] = Math.min(W - r, Math.max(r, x[i]));
      y[i] = Math.min(H - r, Math.max(r, y[i]));
    }
    if (s === 1 && worst < 0.25) break;
  }
  return x.map((v, i) => ({ x: v, y: y[i] }));
}

// ---------- physics

export type Body = {
  key: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** drawn radius, easing to rT */
  r: number;
  rT: number;
  /** alpha, easing to aT (0 fades a gone bubble out, then it is removed) */
  a: number;
  aT: number;
  /** 0 free, 1 held (hover, keyboard, a pinned tip: still, never pushed), 2 dragged (on the pointer) */
  hold: 0 | 1 | 2;
  /** where a dragged body goes (the pointer, less the grab offset) */
  tx: number;
  ty: number;
  /** drift phases, from the key */
  ph: number;
  w1: number;
  w2: number;
  p1: number;
  p2: number;
  ad?: boolean;
};

export type World = { W: number; H: number; t: number; bodies: Body[]; reduced: boolean };

/** The physics step, s (fixed: the loop runs as many as the elapsed time holds). */
export const H_STEP = 1 / 120;
/** Drift acceleration at a 384 px field (scaled by the field's short side), damping, collisions and walls. */
const P = { drift: 7, damp: 1.8, fastAbove: 14, fastDamp: 3, reducedDamp: 12, gap: 2, push: 0.4, e: 0.25, wallPush: 0.5, wallE: 0.35, iters: 2, tauR: 0.6, tauA: 0.4 };

/** A body at (x, y), its drift phases from its key. */
export function makeBody(key: string, x: number, y: number, r: number, ad = false): Body {
  const u = rng(hash(key));
  const b: Body = {
    key,
    x,
    y,
    vx: 0,
    vy: 0,
    r,
    rT: r,
    a: 1,
    aT: 1,
    hold: 0,
    tx: x,
    ty: y,
    ph: 2 * Math.PI * u(),
    w1: 0.07 + 0.09 * u(),
    w2: 0.03 + 0.05 * u(),
    p1: 2 * Math.PI * u(),
    p2: 2 * Math.PI * u(),
  };
  if (ad) b.ad = true;
  return b;
}

const clampIn = (v: number, lo: number, hi: number) => (hi < lo ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));

/**
 * The place with the most room for a circle of radius r: the best point of a grid (8 px, coarser for a big circle) by
 * its smallest gap to the other bodies' edges and to the walls; the first best in scan order (deterministic).
 */
export function emptiestPoint(w: Pick<World, "W" | "H" | "bodies">, r: number): { x: number; y: number } {
  const stepPx = Math.max(8, Math.round(r / 2));
  let best = { x: w.W / 2, y: w.H / 2 };
  let bestGap = -Infinity;
  const live = w.bodies.filter((b) => b.aT > 0 && Number.isFinite(b.x) && Number.isFinite(b.y));
  for (let y = Math.min(r, w.H / 2); y <= w.H - Math.min(r, w.H / 2) + 1e-9; y += stepPx) {
    for (let x = Math.min(r, w.W / 2); x <= w.W - Math.min(r, w.W / 2) + 1e-9; x += stepPx) {
      let gap = Math.min(x - r, w.W - r - x, y - r, w.H - r - y);
      for (const b of live) {
        const g = Math.hypot(b.x - x, b.y - y) - b.r - r;
        if (g < gap) gap = g;
        if (gap <= bestGap) break;
      }
      if (gap > bestGap) {
        bestGap = gap;
        best = { x, y };
      }
    }
  }
  return best;
}

/**
 * One step of H_STEP: drift (a slow turning push from each body's phases; none with reduced motion or while held),
 * damping, the radius and alpha easing, soft collisions (two rounds, a 2 px gap, mass r², held and dragged bodies never
 * pushed; with reduced motion no bounce, only the push apart), soft walls with a hard clamp (no body ever leaves the
 * field), a dragged body on its target. Returns the worst overlap seen, px.
 */
export function step(w: World): number {
  const h = H_STEP;
  const s = Math.min(w.W, w.H) / 384;
  const kR = w.reduced ? 1 : 1 - Math.exp(-h / P.tauR);
  const kA = w.reduced ? 1 : 1 - Math.exp(-h / P.tauA);
  const bodies = w.bodies;
  for (const b of bodies) {
    if (b.hold === 2) {
      const tx = clampIn(b.tx, b.r, w.W - b.r);
      const ty = clampIn(b.ty, b.r, w.H - b.r);
      // the dragged body's velocity (its moves over the step, smoothed) is what its neighbours bump off
      b.vx = 0.7 * b.vx + (0.3 * (tx - b.x)) / h;
      b.vy = 0.7 * b.vy + (0.3 * (ty - b.y)) / h;
      b.x = tx;
      b.y = ty;
    } else if (b.hold === 1) {
      b.vx = 0;
      b.vy = 0;
    } else {
      if (!w.reduced) {
        const th = b.ph + 0.9 * Math.sin(b.w1 * w.t + b.p1) + 0.6 * Math.sin(b.w2 * w.t + b.p2);
        b.vx += P.drift * s * Math.cos(th) * h;
        b.vy += P.drift * s * Math.sin(th) * h;
      }
      let k = Math.exp(-(w.reduced ? P.reducedDamp : P.damp) * h);
      if (!w.reduced && Math.hypot(b.vx, b.vy) > P.fastAbove) k *= Math.exp(-P.fastDamp * h);
      b.vx *= k;
      b.vy *= k;
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
    b.r += (b.rT - b.r) * kR;
    b.a += (b.aT - b.a) * kA;
  }
  for (let i = bodies.length - 1; i >= 0; i--) if (bodies[i].aT === 0 && bodies[i].a < 0.02) bodies.splice(i, 1);
  let worst = 0;
  const n = bodies.length;
  for (let it = 0; it < P.iters; it++) {
    for (let i = 0; i < n; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < n; j++) {
        const c = bodies[j];
        let dx = c.x - a.x;
        let dy = c.y - a.y;
        const min = a.r + c.r + P.gap;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
        let d = Math.hypot(dx, dy);
        if (d >= min) continue;
        if (d < 1e-6) {
          dx = 1;
          dy = 0;
          d = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        const o = min - d;
        if (o > worst) worst = o;
        const ia = a.hold ? 0 : 1 / Math.max(1, a.r * a.r);
        const ic = c.hold ? 0 : 1 / Math.max(1, c.r * c.r);
        const sum = ia + ic;
        if (!sum) continue;
        const pa = (o * P.push * ia) / sum;
        const pc = (o * P.push * ic) / sum;
        a.x -= nx * pa;
        a.y -= ny * pa;
        c.x += nx * pc;
        c.y += ny * pc;
        // with reduced motion a bubble is only pushed out of the way, never sent sliding
        const vn = w.reduced ? 0 : (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (vn < 0) {
          const jj = (-(1 + P.e) * vn) / sum;
          if (!a.hold) {
            a.vx -= jj * ia * nx;
            a.vy -= jj * ia * ny;
          }
          if (!c.hold) {
            c.vx += jj * ic * nx;
            c.vy += jj * ic * ny;
          }
        }
      }
    }
  }
  for (const b of bodies) {
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx) || !Number.isFinite(b.vy)) {
      b.x = NaN;
      const p = emptiestPoint(w, b.r);
      b.x = p.x;
      b.y = p.y;
      b.vx = 0;
      b.vy = 0;
    }
    if (b.hold !== 2) {
      if (b.x < b.r) {
        b.x += (b.r - b.x) * P.wallPush;
        if (b.vx < 0) b.vx = -b.vx * P.wallE;
      }
      if (b.x > w.W - b.r) {
        b.x -= (b.x - (w.W - b.r)) * P.wallPush;
        if (b.vx > 0) b.vx = -b.vx * P.wallE;
      }
      if (b.y < b.r) {
        b.y += (b.r - b.y) * P.wallPush;
        if (b.vy < 0) b.vy = -b.vy * P.wallE;
      }
      if (b.y > w.H - b.r) {
        b.y -= (b.y - (w.H - b.r)) * P.wallPush;
        if (b.vy > 0) b.vy = -b.vy * P.wallE;
      }
    }
    b.x = clampIn(b.x, b.r, w.W - b.r);
    b.y = clampIn(b.y, b.r, w.H - b.r);
  }
  w.t += h;
  return worst;
}

/** The worst overlap between two bodies, px (the 2 px gap not counted). */
export function worstOverlap(bodies: Body[]): number {
  let worst = 0;
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const o = bodies[i].r + bodies[j].r - Math.hypot(bodies[j].x - bodies[i].x, bodies[j].y - bodies[i].y);
      if (o > worst) worst = o;
    }
  }
  return worst;
}

/** Nothing held or dragged, everything slow, every radius and alpha at its target, no overlap: a still field. */
export function isSettled(w: World): boolean {
  for (const b of w.bodies) {
    if (b.hold) return false;
    if (Math.hypot(b.vx, b.vy) >= 2) return false;
    if (Math.abs(b.r - b.rT) >= 0.3 || Math.abs(b.a - b.aT) >= 0.01) return false;
  }
  return worstOverlap(w.bodies) < 0.5;
}

/** The bubble under a point (model units): the top-most drawn (the largest) whose circle holds it; never the ad, which
 * is its own element, and never one fading out. */
export function pickBubble(w: Pick<World, "bodies">, x: number, y: number): Body | null {
  let best: Body | null = null;
  for (const b of w.bodies) {
    if (b.ad || b.aT === 0) continue;
    if (Math.hypot(b.x - x, b.y - y) <= b.r && (!best || b.r > best.r)) best = b;
  }
  return best;
}

/** The fling: the pointer's mean velocity over its last 80 ms (px/s), none when it stopped 60 ms or more before the
 * release, at most 1,000 px/s. A pointer that reports less often than that (a slow touch screen, coalesced events) is
 * measured from the one sample before the window, when that is under 150 ms old. */
export function flingVelocity(samples: { t: number; x: number; y: number }[], now: number): { vx: number; vy: number } {
  const none = { vx: 0, vy: 0 };
  if (samples.length < 2) return none;
  const last = samples[samples.length - 1];
  if (now - last.t > 60) return none;
  let i = samples.length - 1;
  while (i > 0 && samples[i - 1].t >= now - 80) i--;
  if (i === samples.length - 1 && samples[i - 1].t >= now - 150) i--;
  const first = samples[i];
  if (first === last) return none;
  const dt = (last.t - first.t) / 1000;
  if (!(dt > 0)) return none;
  let vx = (last.x - first.x) / dt;
  let vy = (last.y - first.y) / dt;
  const sp = Math.hypot(vx, vy);
  if (sp > 1000) {
    vx *= 1000 / sp;
    vy *= 1000 / sp;
  }
  return { vx, vy };
}

// ---------- labels

/** The bubbles' text sizes: the tiles' (heatmap.ts FONTS) with two larger steps on top, for the reference's large
 * centred ticker on a big bubble; the change line under each. */
export const BUBBLE_FONTS = [40, 34, 28, 22, 18, 15, 13, 11, 10] as const;
export const BUBBLE_SMALL: Record<number, number> = { 40: 18, 34: 16, ...SMALL };

/**
 * What a bubble of radius r shows, each line's size and top (y from the centre, px); "" and 0 are none. `logo` is the
 * logo's side (subnets with a logo or monogram, on a big bubble).
 */
export type BubbleLines = {
  f: number;
  fc: number;
  fn: number;
  logo: number;
  label: string;
  name: string;
  change: string;
  /** each line's top, from the centre */
  y: { logo: number; label: number; name: number; change: number };
};

/** The inner radius text keeps inside (the rim's glow is not written on). */
export const innerRadius = (r: number) => r - Math.max(3, 0.1 * r);

/** The circle's width at height y from its centre (0 outside it). */
export function chordAt(ri: number, y: number): number {
  return Math.abs(y) >= ri ? 0 : 2 * Math.sqrt(ri * ri - y * y);
}

/**
 * The label lines that fit a bubble of radius r, the first that fits: (1) a subnet with a logo, r 44 and up: logo,
 * "SN51", its name (when at least 4 characters of it fit, else left out) and the change; (2) the label and the change,
 * the largest size up to 0.46 r; (3) the label alone, 15 px down to 10; (4) the label shortened at 10 px (two
 * characters and an ellipsis at least); (5) nothing (the tip, the keyboard and the table name it). A line fits when it
 * is no wider than the circle at its top and its bottom. The change line is the tiles' (changeTexts: one decimal, or a
 * whole number that names the same shade); never n/a, as a bubble always has a reading.
 */
export function bubbleLines(t: Pick<HeatTile, "label" | "name" | "change" | "text">, r: number, steps: HeatSteps, logo = false): BubbleLines {
  const ri = innerRadius(r);
  const fit = (s: string, size: number, top: number) => labelWidth(s, size) <= Math.min(chordAt(ri, top), chordAt(ri, top + size));
  const changes = t.text ? [t.text] : typeof t.change === "number" && Number.isFinite(t.change) ? changeTexts(t.change, steps) : [];
  const out = (o: Partial<BubbleLines>): BubbleLines => {
    const f = o.f ?? 0;
    const fc = o.fc ?? 0;
    const fn = o.fn ?? 0;
    const L = o.logo ?? 0;
    const label = o.label ?? "";
    const name = o.name ?? "";
    const change = o.change ?? "";
    const block = (L ? L + (label ? GAP : 0) : 0) + (label ? f : 0) + (name ? GAP + fn : 0) + (change ? GAP + fc : 0);
    let y = -block / 2;
    const at = { logo: 0, label: 0, name: 0, change: 0 };
    if (L) {
      at.logo = y;
      y += L + (label ? GAP : 0);
    }
    if (label) {
      at.label = y;
      y += f;
    }
    if (name) {
      at.name = y + GAP;
      y += GAP + fn;
    }
    if (change) at.change = y + GAP;
    return { f, fc, fn, logo: L, label, name, change, y: at };
  };
  // (1) logo, label, name, change
  if (logo && r >= 44) {
    const L = Math.max(18, Math.min(34, Math.round(0.34 * r)));
    for (const f of BUBBLE_FONTS) {
      if (f > 0.46 * r) continue;
      const fc = BUBBLE_SMALL[f];
      for (const withName of t.name ? [true, false] : [false]) {
        const block = L + GAP + f + (withName ? GAP + fc : 0) + GAP + fc;
        const top = -block / 2;
        if (chordAt(ri, top) < L || chordAt(ri, top + L) < L) continue;
        const ly = top + L + GAP;
        if (!fit(t.label, f, ly)) continue;
        let name = "";
        let cy = ly + f + GAP;
        if (withName) {
          const max = Math.min(chordAt(ri, cy), chordAt(ri, cy + fc));
          const fitted = fitLabel(t.name as string, max, fc);
          if (!fitted || Array.from(fitted).length < Math.min(4, Array.from(t.name as string).length)) continue;
          name = fitted;
          cy += fc + GAP;
        }
        const change = changes.find((c) => fit(c, fc, cy));
        if (!change) continue;
        return out({ f, fc, fn: name ? fc : 0, logo: L, label: t.label, name, change });
      }
    }
  }
  // (2) label and change
  for (const f of BUBBLE_FONTS) {
    if (f > 0.46 * r) continue;
    const fc = BUBBLE_SMALL[f];
    const top = -(f + GAP + fc) / 2;
    if (!fit(t.label, f, top)) continue;
    const change = changes.find((c) => fit(c, fc, top + f + GAP));
    if (change) return out({ f, fc, label: t.label, change });
  }
  // (3) the label alone
  for (const f of [15, 13, 11, 10]) {
    if (f > 0.6 * r && f > 10) continue;
    if (fit(t.label, f, -f / 2)) return out({ f, label: t.label });
  }
  // (4) the label shortened
  const short = fitLabel(t.label, Math.min(chordAt(ri, -5), chordAt(ri, 5)), 10);
  if (short && Array.from(short).length >= 3) return out({ f: 10, label: short });
  return out({});
}

// ---------- words

/**
 * The field's summary (the canvas's accessible name): how many and by what, the largest move, how many rose (up at the
 * table's 2 decimals, heatSummary's rule). "Bubbles for the 60 largest perps by 24H volume. Largest 24H move: HYPE
 * +12.3%. 38 of 60 rose."
 */
export function bubbleAnswer(set: Pick<HeatTile, "label" | "change">[], o: { many: string; by: string; win: string }): string {
  let top: { label: string; change: number } | null = null;
  let up = 0;
  for (const t of set) {
    if (typeof t.change !== "number" || !Number.isFinite(t.change)) continue;
    if (direction(t.change, 2) === "up") up++;
    if (!top || Math.abs(t.change) > Math.abs(top.change)) top = { label: t.label, change: t.change };
  }
  const n = set.length;
  return `Bubbles for the ${n} largest ${o.many} by ${o.by}.${top ? ` Largest ${o.win} move: ${top.label} ${signedPct(top.change, 1)}.` : ""} ${up ? `${up} of ${n}` : `None of ${n}`} rose.`;
}

/** A bubble's rim: the tiles' own step (heatStep, 0 largest fall, 3 flat, 6 largest rise); a "new" subnet is flat. */
export function bubbleStep(change: number | null, steps: HeatSteps): number {
  return heatStep(change, steps) ?? 3;
}

/** How strong a rim glows by its step's distance from flat: a bigger move glows more. */
export function glowOf(step: number): number {
  const d = Math.abs(step - 3);
  return d === 0 ? 0.6 : d === 1 ? 0.75 : d === 2 ? 0.9 : 1;
}

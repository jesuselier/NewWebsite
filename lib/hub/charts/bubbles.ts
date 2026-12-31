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
import { CG_LOGOS, COIN_LOGO_DIR, COIN_LOGOS } from "../coinLogos.ts";
import { MORE_LOGO_DIR, MORE_LOGOS } from "../moreLogos.ts";
import type { BubbleTier } from "./bubbleView.ts";
import { H_STEP } from "./frameTiming.ts";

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

/** A move's size in percent at the one decimal its label shows (shownChange); 0 for no reading. */
export function shownMove(change: number | null | undefined): number {
  if (typeof change !== "number" || !Number.isFinite(change)) return 0;
  return Number((Math.abs(change) * 100).toFixed(1));
}

/**
 * A move's weight: its size in percent at the one decimal its label shows (shownMove) to the power `p`, so a bubble's
 * radius k·w gives an area proportional to the move at p 0.5 (the default, its square root) and squeezes the range of
 * the moves below it (sizeRule); 0 for no reading or a move that reads 0.0%.
 */
export function moveWeight(change: number | null | undefined, p = 0.5): number {
  const m = shownMove(change);
  if (!(m > 0)) return 0;
  return p === 0.5 ? Math.sqrt(m) : Math.pow(m, p);
}

/**
 * The bubbles: the tiles in `must` first (the panel's Top mover and its Gainers and Losers lists, so the movers the
 * panel names are always in the field; Dec 16, 2026 review: the subnet field's 60 largest by market cap left out the
 * day's Top mover, SN43 at -44.9%, shown right above it), then the largest by the tiles' own size (24H volume or open
 * interest; market cap), `n` in all; listed in the tiles' order (largest size first, ties in input order). A tile with
 * no reading for the window is left out (its area would be a move it does not have, and the field never shows n/a),
 * even when named in `must`; a "new" subnet (its `text`) stays, at the floor. Never an Other: bubbles never merge (the
 * table holds the rest).
 */
export function bubbleSet(tiles: HeatTile[], n: number, must: readonly string[] = []): HeatTile[] {
  const ok = tiles
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => Number.isFinite(t.size) && t.size > 0 && ((typeof t.change === "number" && Number.isFinite(t.change)) || !!t.text));
  ok.sort((a, b) => b.t.size - a.t.size || a.i - b.i);
  const max = Math.max(0, n);
  const pick = new Set<string>();
  const byKey = new Map(ok.map((x) => [x.t.key, x]));
  for (const k of must) {
    if (pick.size >= max) break;
    if (byKey.has(k)) pick.add(k);
  }
  for (const x of ok) {
    if (pick.size >= max) break;
    pick.add(x.t.key);
  }
  return ok.filter((x) => pick.has(x.t.key)).map(({ t }) => t);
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

/** The capped bubble's radius is at least this many times the next one's (CAP_LEAD). */
export const CAP_LEAD = 1.2;

/**
 * The largest scale that keeps area following the move under the cap: the second largest move's radius at most
 * rMax / CAP_LEAD, so no bubble but the largest is ever held at the cap, and a held one is still CAP_LEAD times the
 * next (Dec 16, 2026 review: over 1H five subnets from -2.63% to +4.84% sat at the same capped radius). With one move,
 * its radius at the cap. K_MAX when no bubble has a move.
 */
export function capScale(weights: number[], tier: Pick<BubbleTier, "rMax">): number {
  let w1 = 0;
  let w2 = 0;
  for (const w of weights) {
    if (!(w > 0)) continue;
    if (w > w1) {
      w2 = w1;
      w1 = w;
    } else if (w > w2) w2 = w;
  }
  if (!w1) return K_MAX;
  return w2 ? tier.rMax / (CAP_LEAD * w2) : tier.rMax / w1;
}

/**
 * The scale k (radius per unit of weight) whose circles fill the tier's share of the field (bisection, 50 steps), but
 * never above capScale: when the moves are concentrated (one or two large, the rest small) the field fills less rather
 * than flattening the leaders at the cap. 0 when the bubbles at the floor already fill it.
 */
export function solveScale(weights: number[], tier: Pick<BubbleTier, "rMin" | "rMax" | "fill">, W: number, H: number, adArea = 0): number {
  const target = fillTarget(tier, W, H, adArea);
  if (!weights.length || bubbleArea(weights, 0, tier) >= target) return 0;
  const cap = capScale(weights, tier);
  if (bubbleArea(weights, cap, tier) <= target) return cap;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 80 && bubbleArea(weights, hi, tier) < target; i++) hi *= 2;
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    if (bubbleArea(weights, m, tier) < target) lo = m;
    else hi = m;
  }
  return Math.min(cap, (lo + hi) / 2);
}

/**
 * Whether a held scale stays across a live price: the newly solved scale within K_HOLD of it, and still no more than
 * one bubble at the cap. Else the field takes the new scale (its radii ease to it).
 */
export const K_HOLD = [0.9, 1.08] as const;
export function keepScale(held: number, solved: number, weights: number[], tier: Pick<BubbleTier, "rMin" | "rMax">): boolean {
  if (!(held > 0) || !(solved > 0) || held >= K_MAX || solved >= K_MAX) return held === solved;
  const q = solved / held;
  if (q < K_HOLD[0] || q > K_HOLD[1]) return false;
  let atCap = 0;
  for (const w of weights) if (w > 0 && held * w >= tier.rMax) atCap++;
  return atCap <= 1;
}

/**
 * The size rule (Dec 16, 2026: Jesus, "for subnets it's quite empty there lots of empty space"): with area by the move
 * (p 0.5) one or two outliers set the scale through the cap (capScale), and the rest sat at the floor: over 1D SN66 at
 * +101.2% and SN14 at -49.5% held the subnet field at 25% of the 1,520 by 380 field, 42 of its 60 bubbles at the floor.
 * `p` is the power of the move a bubble's weight takes (moveWeight): the largest on a 0.01 grid from SIZE_P's 0.5 down
 * to 0.25 whose field reaches the tier's fill with at most FLOOR_SHARE of the bubbles at the floor, so a field that
 * already fills with area by the move keeps it (the crypto heatmap by volume, most days). When more than that share
 * read 0.0% (they sit at the floor whatever p), the largest power that fills with as few at the floor as any power
 * leaves (freshRule). When even 0.25 cannot fill (a synthetic +500% and +400% over moves of 1%), the floor rises
 * instead: `floor` is the least weight a bubble with a move takes, the smallest that fills. Either way a bigger move
 * never draws a smaller bubble (ties only at the floor or the cap), the capped leader stays CAP_LEAD times the next,
 * and the rule is pure: the same moves give the same p.
 * A live price keeps the field's rule while it still nearly fills (keepRule), so p does not step at every tick and the
 * engine's keepScale holds the scale as it did with area by the move.
 */
export type SizeRule = { p: number; floor: number };
export const SIZE_P = [0.25, 0.5] as const;
export const FLOOR_SHARE = 0.5;
export const AREA_RULE: SizeRule = { p: 0.5, floor: 0 };

/** A bubble's weight under a size rule: its move to the rule's power, at least the rule's floor (a move only). */
export function ruleWeight(change: number | null | undefined, rule: SizeRule): number {
  const w = moveWeight(change, rule.p);
  return w > 0 ? Math.max(w, rule.floor) : 0;
}

/** The weights of shown moves (percent, 0 for none) under a rule. */
function weightsOf(moves: number[], p: number, floor: number): number[] {
  return moves.map((m) => (m > 0 ? Math.max(p === 0.5 ? Math.sqrt(m) : Math.pow(m, p), floor) : 0));
}

/** The circles' area and how many sit at the floor, at the scale the engine solves for these weights. */
function fieldOf(ws: number[], tier: Pick<BubbleTier, "rMin" | "rMax" | "fill">, W: number, H: number, adArea: number) {
  const k = solveScale(ws, tier, W, H, adArea);
  let area = 0;
  let floored = 0;
  for (const w of ws) {
    const r = bubbleRadius(w, k, tier);
    area += Math.PI * r * r;
    if (r <= tier.rMin + 1e-6) floored++;
  }
  return { area, floored };
}

/**
 * The size rule for a field's moves (shown moves in percent, 0 for none or a new subnet), at its tier and size, the
 * ad's circle (crypto) taken out of the target as solveScale does.
 */
export function sizeRule(
  moves: number[],
  tier: Pick<BubbleTier, "rMin" | "rMax" | "fill">,
  W: number,
  H: number,
  adArea = 0,
  held: SizeRule | null = null,
): SizeRule {
  const fresh = freshRule(moves, tier, W, H, adArea);
  return held && keepRule(held, fresh, moves, tier, W, H, adArea) ? held : fresh;
}

/**
 * Whether a live price keeps the held rule (the field's, solved for the same window, size switch and width): the same
 * as the new one; or, both powers with no rising floor, the new one at most RULE_HOLD.p above it (a field that needs
 * much less squeezing takes it) while the held one still fills RULE_HOLD.fill of the target with at most
 * RULE_HOLD.floor more of the bubbles at the floor than the share freshRule allows (FLOOR_SHARE, or the fewest any
 * power leaves there when most moves read 0.0%); or both a rising floor at the same power within RULE_HOLD.floorW of
 * each other. On the live reads with every move nudged by 0.1 of a point a tick, the field then re-scales about as
 * often as with area by the move (HUB-NOTES, Dec 16, 2026). A rule that changes reaches the engine under a new scale
 * key (BubbleField.tsx), so the engine solves its scale afresh for the new weights.
 */
export const RULE_HOLD = { p: 0.1, fill: 0.97, floor: 0.05, floorW: 0.1 } as const;
export function keepRule(
  held: SizeRule,
  fresh: SizeRule,
  moves: number[],
  tier: Pick<BubbleTier, "rMin" | "rMax" | "fill">,
  W: number,
  H: number,
  adArea = 0,
): boolean {
  if (held.p === fresh.p && held.floor === fresh.floor) return true;
  if (held.floor > 0 || fresh.floor > 0) {
    return held.floor > 0 && fresh.floor > 0 && held.p === fresh.p && Math.abs(Math.log(fresh.floor / held.floor)) <= RULE_HOLD.floorW;
  }
  if (fresh.p - held.p > RULE_HOLD.p + 1e-9) return false;
  const f = fieldOf(weightsOf(moves, held.p, 0), tier, W, H, adArea);
  if (f.area < RULE_HOLD.fill * fillTarget(tier, W, H, adArea)) return false;
  const share = Math.floor(FLOOR_SHARE * moves.length);
  const allowed = f.floored <= share ? share : Math.max(share, fieldOf(weightsOf(moves, fresh.p, 0), tier, W, H, adArea).floored);
  return f.floored <= allowed + Math.ceil(RULE_HOLD.floor * moves.length);
}

/**
 * The rule solved afresh. A bubble whose move reads 0.0% (or a new subnet) sits at the floor whatever p, so when more
 * than FLOOR_SHARE of them do, no power keeps the share: then the largest power that fills with as few at the floor as
 * any power that fills leaves there (Dec 16, 2026 review: the share alone fell to p 0.25 the moment the 0.0% moves
 * passed half, over 1H about 45 of 100 most hours, though area by the move filled). When no power fills, the floor
 * rises; when even a floor at the second largest weight cannot fill (a handful of bubbles in a wide field), the most
 * squeezed power with no floor, so the moves keep their order in the bubbles' sizes rather than all but the leader
 * flattened to one size for no fill gained.
 */
function freshRule(moves: number[], tier: Pick<BubbleTier, "rMin" | "rMax" | "fill">, W: number, H: number, adArea: number): SizeRule {
  if (!moves.some((m) => m > 0)) return AREA_RULE;
  const target = fillTarget(tier, W, H, adArea) * 0.999;
  const share = Math.floor(FLOOR_SHARE * moves.length);
  const hi = Math.round(SIZE_P[1] * 100);
  const lo = Math.round(SIZE_P[0] * 100);
  // the powers that fill but leave more than the share at the floor, largest power first
  const over: { p: number; floored: number }[] = [];
  for (let i = hi; i >= lo; i--) {
    const f = fieldOf(weightsOf(moves, i / 100, 0), tier, W, H, adArea);
    if (f.area < target) continue;
    if (f.floored <= share) return { p: i / 100, floor: 0 };
    over.push({ p: i / 100, floored: f.floored });
  }
  if (over.length) {
    let fewest = over[0].floored;
    for (const x of over) fewest = Math.min(fewest, x.floored);
    for (const x of over) if (x.floored === fewest) return { p: x.p, floor: 0 };
  }
  // no power fills: the floor rises at the most squeezed power, as little as fills
  const p = SIZE_P[0];
  const base = weightsOf(moves, p, 0);
  const desc = [...base].sort((a, b) => b - a);
  let a = 0;
  let b = desc[1] > 0 ? desc[1] : desc[0];
  if (fieldOf(weightsOf(moves, p, b), tier, W, H, adArea).area < target) return { p, floor: 0 };
  for (let it = 0; it < 40; it++) {
    const m = (a + b) / 2;
    if (fieldOf(weightsOf(moves, p, m), tier, W, H, adArea).area >= target) b = m;
    else a = m;
  }
  return { p, floor: b };
}

// ---------- where they start

/**
 * The bubbles' first places: a jittered grid, the radii grown from 0.6 to 1 over the first 60 rounds while overlapping
 * pairs are pushed apart (by mass, r²) and held inside the walls, until the worst overlap is under PACK_DONE (0.25 px,
 * at most 500 rounds). The cells are shuffled, then the cells off the walls go first, so the largest bubbles start
 * inside the field and the smallest along its edges (Dec 16, 2026: with 100 bubbles in the taller desktop field, a
 * column of large bubbles started against a wall trapped small ones in a corner, and 29 of 200 first packings of the
 * live data, moves varied, ended with an overlap that a still field with reduced motion then crept out of, by up to 8
 * px; 8 of 200 with the large ones inside). A packing that still ends with an overlap is tried again from another
 * shuffle (at most SEED_TRIES in all, the best kept): none of the 200 then did. Seeded by `seed` and the keys: the same
 * data at the same size gives the same field.
 */
export const PACK_DONE = 0.25;
export const SEED_TRIES = 3;
export function seedPack(radii: number[], keys: string[], W: number, H: number, seed = ""): { x: number; y: number }[] {
  let best: { pos: { x: number; y: number }[]; worst: number } | null = null;
  for (let a = 0; a < SEED_TRIES; a++) {
    const p = seedOnce(radii, keys, W, H, a ? `${seed}#${a}` : seed);
    if (!best || p.worst < best.worst) best = p;
    if (p.worst < PACK_DONE) break;
  }
  return best ? best.pos : [];
}

function seedOnce(radii: number[], keys: string[], W: number, H: number, seed: string) {
  const n = radii.length;
  const rnd = rng(hash(`${seed}|${W}x${H}|${keys.join(",")}`));
  const cols = Math.max(1, Math.round(Math.sqrt((n * W) / H)));
  const rows = Math.max(1, Math.ceil(n / cols));
  const shuffled = Array.from({ length: rows * cols }, (_, i) => i);
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const edge = (c: number) => c % cols === 0 || c % cols === cols - 1 || c < cols || c >= (rows - 1) * cols;
  const cells = [...shuffled.filter((c) => !edge(c)), ...shuffled.filter(edge)];
  const order = radii.map((_, i) => i).sort((a, b) => radii[b] - radii[a] || (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : 0));
  const x = new Array<number>(n).fill(0);
  const y = new Array<number>(n).fill(0);
  order.forEach((i, o) => {
    const c = cells[o];
    x[i] = ((c % cols) + 0.25 + 0.5 * rnd()) * (W / cols);
    y[i] = (Math.floor(c / cols) + 0.25 + 0.5 * rnd()) * (H / rows);
  });
  return relaxRounds(x, y, radii, W, H, 60);
}

/**
 * The packing's rounds from given places: overlapping pairs pushed apart (by mass, r²) and held inside the walls, the
 * radii grown from 0.6 over the first `grow` rounds (0: at full size from the start), until the worst overlap is under
 * PACK_DONE (at most 500 rounds). seedPack's, and the field's new homes after its set or scale changes (repack). A pair
 * is tested on its squared distance first (Math.hypot was most of the time: 100 bubbles packed in 39 ms, now 3, Dec 16,
 * 2026).
 */
export function relaxPack(x0: number[], y0: number[], radii: number[], W: number, H: number, grow = 0): { x: number; y: number }[] {
  return relaxRounds(x0, y0, radii, W, H, grow).pos;
}

function relaxRounds(x0: number[], y0: number[], radii: number[], W: number, H: number, grow: number) {
  const n = radii.length;
  const x = [...x0];
  const y = [...y0];
  let worst = 0;
  for (let it = 0; it < 500; it++) {
    const s = grow > 0 ? Math.min(1, 0.6 + (0.4 * it) / grow) : 1;
    worst = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = x[j] - x[i];
        let dy = y[j] - y[i];
        const min = (radii[i] + radii[j]) * s + 2;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        let d = Math.sqrt(d2);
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
    if (s === 1 && worst < PACK_DONE) break;
  }
  return { pos: x.map((v, i) => ({ x: v, y: y[i] })), worst };
}

// ---------- physics

export type Body = {
  key: string;
  x: number;
  y: number;
  /** the velocity of the last step (px/s): the wander and the way home plus `fx, fy` */
  vx: number;
  vy: number;
  /** the free velocity (a fling, a bump): it slows down by itself, on top of the wander and the way home */
  fx: number;
  fy: number;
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
  /** its home: its place in the packed field, which it wanders around and comes back to after a drag or a bump */
  hx: number;
  hy: number;
  /** the wander's speeds (rad/s) and phases, from the key */
  wx: number;
  wy: number;
  p1: number;
  p2: number;
  ad?: boolean;
};

export type World = { W: number; H: number; t: number; bodies: Body[]; reduced: boolean };

/** The physics step, s (frameTiming.ts H_STEP, shared with the loop's timing): exported here as before. */
export { H_STEP };
/**
 * The motion, px and s at a 384 px field (the way home scaled by the field's short side, the wander only down: a taller
 * field never wanders more, see homeAt): each bubble
 * wanders around its home (amplitude `wander`, a slow Lissajous path, 3 to 5 px/s) and goes back to it at `home` per
 * second of distance, at most `homeMax` px/s (a dragged or flung bubble, and the ones it pushed, are home in about 2 s,
 * so the field packs itself again; Dec 16, 2026 review: holes 200 px across stayed for 20 s and more), less while its
 * free velocity is fast (a fling glides first: the way home is weighed 1 / (1 + (speed / `glide`)²)). The free velocity
 * (a fling, a bump) slows by `damp` per second, by `damp + fastDamp` above `fastAbove` px/s. Collisions: a 2 px gap,
 * mass r², two rounds a step, restitution `e`; soft walls. Radius and alpha ease over `tauR` and `tauA` s.
 */
const P = { wander: 12, home: 2, homeMax: 240, glide: 120, damp: 1.8, fastAbove: 14, fastDamp: 3, reducedDamp: 12, gap: 2, push: 0.4, e: 0.25, wallPush: 0.5, wallE: 0.35, iters: 2, tauR: 0.6, tauA: 0.4 };

/** A body at (x, y), home there, its wander from its key. */
export function makeBody(key: string, x: number, y: number, r: number, ad = false): Body {
  const u = rng(hash(key));
  const b: Body = {
    key,
    x,
    y,
    vx: 0,
    vy: 0,
    fx: 0,
    fy: 0,
    r,
    rT: r,
    a: 1,
    aT: 1,
    hold: 0,
    tx: x,
    ty: y,
    hx: x,
    hy: y,
    wx: 0.24 + 0.16 * u(),
    wy: 0.24 + 0.16 * u(),
    p1: 2 * Math.PI * u(),
    p2: 2 * Math.PI * u(),
  };
  if (ad) b.ad = true;
  return b;
}

/**
 * A body's home now (its packed place plus its wander) and how fast that point moves (px, px/s). The wander's
 * amplitude follows the field's short side below 384 px (phones) and stops there: in the taller desktop field (560 to
 * 640 px, Dec 16, 2026) it grew to 17 to 20 px, and with 100 packed bubbles neighbours drifting into each other
 * overlapped by more than 1 px in 9.6% of moments (up to 4.6 px); held at the 384 px field's 12 px, 2.2% (at most 1.9
 * px), main's 60 at 384 px 0.4% (at most 1.7).
 */
export function homeAt(w: Pick<World, "W" | "H" | "t">, b: Body): { x: number; y: number; vx: number; vy: number } {
  const A = P.wander * Math.min(1, Math.min(w.W, w.H) / 384);
  const ax = b.wx * w.t + b.p1;
  const ay = b.wy * w.t + b.p2;
  return { x: b.hx + A * Math.sin(ax), y: b.hy + A * Math.sin(ay), vx: A * b.wx * Math.cos(ax), vy: A * b.wy * Math.cos(ay) };
}

/**
 * New homes for the field after its set, its scale or its size changes: the bodies that stay (not fading out) packed
 * again from where they are, at their target radii (relaxPack), so no two homes overlap and nobody is held against a
 * neighbour; the bodies then make their way there.
 */
export function repack(w: World): void {
  const live = w.bodies.filter((b) => b.aT > 0);
  if (!live.length || !(w.W > 0) || !(w.H > 0)) return;
  // from where each is, less its wander's offset now (so a body already at home keeps it)
  const off = live.map((b) => {
    const h = homeAt(w, b);
    return { x: h.x - b.hx, y: h.y - b.hy };
  });
  const pos = relaxPack(
    live.map((b, i) => (Number.isFinite(b.x) ? b.x - off[i].x : w.W / 2)),
    live.map((b, i) => (Number.isFinite(b.y) ? b.y - off[i].y : w.H / 2)),
    live.map((b) => b.rT),
    w.W,
    w.H,
  );
  live.forEach((b, i) => {
    b.hx = pos[i].x;
    b.hy = pos[i].y;
  });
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
 * One step of `h` s (H_STEP unless the loop splits a frame otherwise): each free body's velocity is the way to its home (homeAt: its wander's point now, plus that
 * point's own motion; none with reduced motion) plus its free velocity, which slows by itself; the radius and alpha
 * easing; soft collisions (two rounds, a 2 px gap, mass r², held and dragged bodies never pushed; a bump changes the
 * free velocity; with reduced motion no bounce, only the push apart), soft walls with a hard clamp (no body ever leaves
 * the field), a dragged body on its target. Returns the worst overlap seen, px.
 */
export function step(w: World, dt: number = H_STEP): number {
  const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, H_STEP) : H_STEP;
  const s = Math.min(w.W, w.H) / 384;
  const kR = w.reduced ? 1 : 1 - Math.exp(-h / P.tauR);
  const kA = w.reduced ? 1 : 1 - Math.exp(-h / P.tauA);
  const homeMax = P.homeMax * s;
  const bodies = w.bodies;
  for (const b of bodies) {
    if (b.hold === 2) {
      const tx = clampIn(b.tx, b.r, w.W - b.r);
      const ty = clampIn(b.ty, b.r, w.H - b.r);
      // the dragged body's velocity (its moves over the step, smoothed) is what its neighbours bump off
      b.vx = 0.7 * b.vx + (0.3 * (tx - b.x)) / h;
      b.vy = 0.7 * b.vy + (0.3 * (ty - b.y)) / h;
      b.fx = b.vx;
      b.fy = b.vy;
      b.x = tx;
      b.y = ty;
    } else if (b.hold === 1) {
      b.vx = 0;
      b.vy = 0;
      b.fx = 0;
      b.fy = 0;
    } else {
      let gx = 0;
      let gy = 0;
      if (!w.reduced) {
        const at = homeAt(w, b);
        gx = at.vx + P.home * (at.x - b.x);
        gy = at.vy + P.home * (at.y - b.y);
        // a fast fling glides first and turns for home as it slows (the way home fades in under `glide` px/s)
        const f = Math.hypot(b.fx, b.fy) / P.glide;
        const g = Math.hypot(gx, gy);
        const m = Math.min(1, homeMax / Math.max(1e-9, g)) / (1 + f * f);
        gx *= m;
        gy *= m;
      }
      let k = Math.exp(-(w.reduced ? P.reducedDamp : P.damp) * h);
      if (!w.reduced && Math.hypot(b.fx, b.fy) > P.fastAbove) k *= Math.exp(-P.fastDamp * h);
      b.fx *= k;
      b.fy *= k;
      b.vx = gx + b.fx;
      b.vy = gy + b.fy;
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
          // the bump goes into the free velocities (the way home is worked out again each step)
          const jj = (-(1 + P.e) * vn) / sum;
          if (!a.hold) {
            a.vx -= jj * ia * nx;
            a.vy -= jj * ia * ny;
            a.fx -= jj * ia * nx;
            a.fy -= jj * ia * ny;
          }
          if (!c.hold) {
            c.vx += jj * ic * nx;
            c.vy += jj * ic * ny;
            c.fx += jj * ic * nx;
            c.fy += jj * ic * ny;
          }
        }
      }
    }
  }
  for (const b of bodies) {
    if (![b.x, b.y, b.vx, b.vy, b.fx, b.fy, b.hx, b.hy].every(Number.isFinite)) {
      b.x = NaN;
      const p = emptiestPoint(w, b.r);
      b.x = p.x;
      b.y = p.y;
      b.hx = p.x;
      b.hy = p.y;
      b.vx = 0;
      b.vy = 0;
      b.fx = 0;
      b.fy = 0;
    }
    if (b.hold !== 2) {
      // a wall sends the free velocity back, softened (the way home never points far out of the field)
      if (b.x < b.r) {
        b.x += (b.r - b.x) * P.wallPush;
        if (b.fx < 0) b.fx = -b.fx * P.wallE;
      }
      if (b.x > w.W - b.r) {
        b.x -= (b.x - (w.W - b.r)) * P.wallPush;
        if (b.fx > 0) b.fx = -b.fx * P.wallE;
      }
      if (b.y < b.r) {
        b.y += (b.r - b.y) * P.wallPush;
        if (b.fy < 0) b.fy = -b.fy * P.wallE;
      }
      if (b.y > w.H - b.r) {
        b.y -= (b.y - (w.H - b.r)) * P.wallPush;
        if (b.fy > 0) b.fy = -b.fy * P.wallE;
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
 * side of the logo or monogram disc: above the label, or alone in the middle (no label: a logo too small a bubble
 * cannot hold with its ticker and change).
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
 * A bubble's mark, as its logo stands: "none" (no mark: text only), "mono" (the monogram: a perp or subnet without a
 * logo image, or one whose image failed), "img" (its logo image has loaded), "wait" (the image is loading). `true`
 * reads as "mono", `false` as "none".
 */
export type BubbleMark = "none" | "mono" | "img" | "wait";

/**
 * A logo above the label: about a third of the bubble's diameter at most (logoTarget), and as small as LOGO_MIN when
 * that is what lets the ticker and the change fit under it (Dec 16, 2026, review: they matter more than the logo).
 */
export const LOGO_MIN = 10;
export const logoTarget = (r: number) => Math.round((2 * r) / 3);
/** A logo alone in a bubble too small for it and its text: 1.3 r across (the reference's small bubbles). */
export const logoAlone = (r: number) => Math.round(1.3 * r);
/** The label beside a logo is at least this share of r (and 10 px, the text's own floor): never a speck under a big logo. */
const LOGO_TEXT_MIN = 0.26;
/** The gap under a small logo (under 16 px): 2 px, not GAP, so the stack fits the smallest bubbles that hold text. */
const LOGO_GAP_SMALL = 2;
/**
 * The ink of a ticker or change line of size f whose box starts at top: capitals, digits, signs and % sit between
 * about 0.07 f and 0.8 f (the baseline; drawn at top + 0.8 f), so the logo layouts check the circle's width there,
 * with a margin (0.05 f to 0.85 f), not at the box's edges.
 */
export const inkOf = (top: number, f: number): [number, number] => [top + 0.05 * f, top + 0.85 * f];

/**
 * The label lines that fit a bubble of radius r, the first that fits. With a logo image (`mark` "img", Dec 16, 2026,
 * like the reference: banterbubbles.com), and the same while it loads ("wait": its slot stays empty until the image
 * comes, so nothing moves when it does): (I) the logo above the label and the change, the logo as large as fits from a
 * third of the diameter (logoTarget) down to LOGO_MIN, the label from 0.46 r down to 0.26 r (10 px at least), the
 * stack centred, or raised by up to 0.2 r when that is what makes it fit, the subnet's name under the label only when it
 * fits beside the full-size logo; (II) else the logo alone in the middle, logoAlone(r) across, no text: every bubble
 * with a logo shows it, whatever its size. (I) holds the ticker and the change wherever the text alone would (2) hold
 * them, but in the smallest of those bubbles (r about 22 to 24 for a short ticker), where the logo shows alone. With
 * the monogram (`mark` "mono"): (1) r 44 and up: monogram, "SN51", the name (when at least 4 characters of it fit,
 * else left out) and the change. Then, and with no mark: (2) the label and the change, the largest size up to 0.46 r;
 * (3) the label alone, 15 px down to 10; (4) the label shortened at 10 px (two characters and an ellipsis at least);
 * (5) nothing (the tip, the keyboard and the table name it). A line fits when it is no wider than the circle at its
 * top and its bottom (in (I), its ink's top and bottom, inkOf). The change line is the tiles' (changeTexts: one
 * decimal, or a whole number that names the same shade); never n/a, as a bubble always has a reading.
 */
export function bubbleLines(t: Pick<HeatTile, "label" | "name" | "change" | "text">, r: number, steps: HeatSteps, mark: boolean | BubbleMark = false): BubbleLines {
  const m: BubbleMark = mark === true ? "mono" : mark === false ? "none" : mark;
  if (m === "img" || m === "wait") {
    const withLogo = logoLines(t, r, steps);
    if (withLogo) return withLogo;
    const L = logoAlone(r);
    return { f: 0, fc: 0, fn: 0, logo: L, label: "", name: "", change: "", y: { logo: -L / 2, label: 0, name: 0, change: 0 } };
  }
  return textLines(t, r, steps, m !== "none");
}

/** (I): a logo image above the label (and the name) and the change, or null when they do not fit together. */
function logoLines(t: Pick<HeatTile, "label" | "name" | "change" | "text">, r: number, steps: HeatSteps): BubbleLines | null {
  const ri = innerRadius(r);
  const fitInk = (s: string, size: number, top: number) => {
    const [a, b] = inkOf(top, size);
    return labelWidth(s, size) <= Math.min(chordAt(ri, a), chordAt(ri, b));
  };
  const changes = t.text ? [t.text] : typeof t.change === "number" && Number.isFinite(t.change) ? changeTexts(t.change, steps) : [];
  if (!changes.length) return null;
  const L0 = logoTarget(r);
  const lift = Math.round(0.2 * r);
  // the label at 0.26 r at least; only when nothing fits so (a long ticker on a big bubble) down to 10 px
  const floors = LOGO_TEXT_MIN * r > 10 ? [LOGO_TEXT_MIN * r, 10] : [10];
  for (const fMin of floors) {
    for (let L = L0; L >= LOGO_MIN; L--) {
      const gap = L < 16 ? LOGO_GAP_SMALL : GAP;
      // centred first (a smaller label before a raised stack), then raised a pixel at a time
      for (let up = 0; up <= lift; up++) {
        for (const f of BUBBLE_FONTS) {
          if (f > 0.46 * r || f < fMin) continue;
          const fc = BUBBLE_SMALL[f];
          for (const withName of t.name && L === L0 && up === 0 ? [true, false] : [false]) {
            // the stack, its last line counted to its ink's bottom
            const block = L + gap + f + (withName ? GAP + fc : 0) + gap + 0.85 * fc;
            const top = -block / 2 - up;
            if (chordAt(ri, top) < L || chordAt(ri, top + L) < L) continue;
            const ly = top + L + gap;
            if (!fitInk(t.label, f, ly)) continue;
            let name = "";
            let cy = ly + f + gap;
            if (withName) {
              const max = Math.min(chordAt(ri, ly + f + GAP), chordAt(ri, ly + f + GAP + fc));
              const fitted = fitLabel(t.name as string, max, fc);
              if (!fitted || Array.from(fitted).length < Math.min(4, Array.from(t.name as string).length)) continue;
              name = fitted;
              cy = ly + f + GAP + fc + gap;
            }
            const change = changes.find((c) => fitInk(c, fc, cy));
            if (!change) continue;
            return { f, fc, fn: name ? fc : 0, logo: L, label: t.label, name, change, y: { logo: top, label: ly, name: name ? ly + f + GAP : 0, change: cy } };
          }
        }
      }
    }
  }
  return null;
}

/** The monogram's and the text's lines: (1) to (5). */
function textLines(t: Pick<HeatTile, "label" | "name" | "change" | "text">, r: number, steps: HeatSteps, logo: boolean): BubbleLines {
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
 * table's 2 decimals, heatSummary's rule). "Bubbles for 60 perps: the Top mover, the Gainers and Losers and the
 * largest by 24H volume. Largest 24H move: HYPE +12.3%. 38 of 60 rose." (`movers` false: "Bubbles for the 60 largest
 * perps by 24H volume."; `moverWords` names the movers another way: the coins' field, "the biggest 24H gainers and
 * losers".)
 */
export function bubbleAnswer(
  set: Pick<HeatTile, "label" | "change">[],
  o: { many: string; by: string; win: string; movers?: boolean; moverWords?: string },
): string {
  let top: { label: string; change: number } | null = null;
  let up = 0;
  for (const t of set) {
    if (typeof t.change !== "number" || !Number.isFinite(t.change)) continue;
    if (direction(t.change, 2) === "up") up++;
    if (!top || Math.abs(t.change) > Math.abs(top.change)) top = { label: t.label, change: t.change };
  }
  const n = set.length;
  const what = o.movers ? `${n} ${o.many}: ${o.moverWords ?? "the Top mover, the Gainers and Losers"} and the largest by ${o.by}` : `the ${n} largest ${o.many} by ${o.by}`;
  return `Bubbles for ${what}.${top ? ` Largest ${o.win} move: ${top.label} ${signedPct(top.change, 1)}.` : ""} ${up ? `${up} of ${n}` : `None of ${n}`} rose.`;
}

/**
 * A perp's mark in the crypto Bubbles view (Dec 16, 2026): its logo file when the refresh script made one
 * (lib/hub/coinLogos.ts: Hyperliquid's own app icon, a static WebP of ours), else none; the monogram is the name's
 * first letter or digit, the one after the k of a k perp (kPEPE: P), as the subnets' is. A CoinGecko coin (its key
 * "cg:" and the id, Dec 17, 2026) takes the file the manifest names for its id (a perp's when it is the same asset,
 * else one baked from CoinGecko's image), else the Tier List's own file of it (moreLogos.ts, Dec 31, 2026), else none, and the first letter of its label (its symbol). The field draws a
 * mark only with a file (BubbleField: `coin.src`), so a perp or coin without one shows its name or symbol and its change
 * as text, no image: a coin that enters the top 100 before the script has made its file never shows a broken image.
 */
export function coinMark(coin: string, label = ""): { src: string | null; letter: string } {
  if (coin.startsWith("cg:")) {
    const id = coin.slice(3);
    const file = CG_LOGOS.get(id);
    const ch = /[\p{L}\p{N}]/u.exec(label);
    return { src: file ? `${COIN_LOGO_DIR}/${file}.webp` : MORE_LOGOS.has(id) ? `${MORE_LOGO_DIR}/${id}.webp` : null, letter: ch ? ch[0].toUpperCase() : "" };
  }
  const base = /^k[A-Z0-9]/.test(coin) ? coin.slice(1) : coin;
  const ch = /[\p{L}\p{N}]/u.exec(base);
  return { src: COIN_LOGOS.has(coin) ? `${COIN_LOGO_DIR}/${coin}.webp` : null, letter: ch ? ch[0].toUpperCase() : "" };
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

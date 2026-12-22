"use client";

import { useEffect, useRef, type RefObject } from "react";
import { FIRE_FOOT, FIRE_FS, FIRE_RAMP, FIRE_UNIFORMS, FIRE_VS, SPARK_TINTS, fireBase, fireShield, fireUnit, hexRgb } from "@/lib/hub/charts/fireShader";
import { heatCell, heatField, heatFlare, heatFloor, heatStep, heatStill, type HeatField } from "@/lib/hub/charts/fireFallback";
import {
  FIRE_LEVELS,
  FIRE_STILL,
  burstCount,
  burstPower,
  burstSkip,
  emberDpr,
  emberRate,
  fireDrawEvery,
  fireGovFrame,
  fireGovQuiet,
  fireGovStart,
  fireDrawLevel,
  fireHalf,
  fireHeat,
  fireIsPhone,
  fireStartLevel,
  flareAmount,
  flareDecay,
  flareX,
  frameInterval,
  pingCost,
  sparkCap,
  type FireGov,
} from "@/lib/hub/charts/fireGovernor";

// The burns page's fire (joinswarm.ai/burns, Dec 17, 2026): the hero's layers behind the text, aria-hidden, never hit
// by the pointer (fire.css):
// 1. .fire-hearth, the CSS hearth (an ember band and a radial): the whole fire without JavaScript, before the engine
//    starts and after a lost WebGL context; at 0.55 under the live fire and the still frame.
// 2. canvas#fire: the WebGL1 flame field (lib/hub/charts/fireShader.ts) in a low resolution buffer CSS stretches over
//    the hero's lower 76% (64% on a desktop); without WebGL the canvas 2D heat field (fireFallback.ts) in its place.
// 3. canvas#embers: 2D at the screen's resolution (at most 2, times 0.75 below level 2): ambient embers (radial sprites
//    in four temperatures, rising and swaying, fading in the hero's top 30%), and a block's burst as short batched
//    streaks, 'lighter' compositing, dimmed to 30% over the text.
// The engine starts after the first paint, when the browser is idle (the hearth is the first view's backdrop), stops
// off screen (an IntersectionObserver, 64 px margin) and in a hidden tab, and under reduced motion draws one still
// frame and stops (a matchMedia listener follows the setting). Its quality level is lib/hub/charts/fireGovernor.ts's.
//
// The page drives it two ways:
// - the `rate` prop, τ burned a block over the page's rate window: the flames' height (fireHeat, eased);
// - flareBlock(block, step, then) for each new block: the flare and the burst in the next animation frame (frame 0),
//   then `then(1)` one frame later (the hero's number, chip and pill), `then(2)` the frame after (the ledger row, the
//   fuse, today's coal), `then(3)` when idle (the other tiles). The stages run with the fire off too.
//
// No URL flags and no simulated blocks. A test harness may opt in to readouts before the field mounts by setting
// window.__burnsFx to true (or { pin: level }); the engine then replaces it with { stats(), pin }. Nothing on the site
// sets it, and the engine only checks it once.

const REDUCED = "(prefers-reduced-motion: reduce)";

type Engine = {
  setRate(rate: number): void;
  flare(step: number): void;
  destroy(): void;
};

/** The page's one mounted field, for flareBlock. */
let current: Engine | null = null;
/** The newest block a flare was asked for: a repeat or an older one (a reorg, the best and the finalized) does not flare. */
let lastBlock = -Infinity;

export type FireStage = 1 | 2 | 3;

/**
 * A new block for the fire: its number and its burn (TaoBurnedThisBlock, τ). The fire flares in the next animation
 * frame (frame 0, the canvas only) when the block is newer than the last one flared; `then` runs the page's own updates
 * staggered after it: `then(1)` in the frame after (the hero), `then(2)` in the next (transforms and opacity: the
 * ledger, the fuse, the coal), `then(3)` when the browser is idle (the other tiles). Every stage runs once and in order,
 * whether or not the fire is on (reduced motion, off screen, no WebGL); in a hidden tab, with no frames, they all run
 * within a second. A store update inside a stage (useSyncExternalStore) renders before that frame paints.
 */
export function flareBlock(block: number, step: number, then?: (stage: FireStage) => void): void {
  if (Number.isFinite(block) && block > lastBlock) {
    lastBlock = block;
    if (current) current.flare(step);
  }
  if (!then) return;
  let done = 0;
  const run = (s: FireStage) => {
    while (done < s) {
      done++;
      then(done as FireStage);
    }
  };
  const timer = window.setTimeout(() => run(3), 600);
  const idle = () => {
    const end = () => {
      window.clearTimeout(timer);
      run(3);
    };
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(end, { timeout: 500 });
    else window.setTimeout(end, 50);
  };
  // frame 0 is the next frame (the fire's flare); stage 1 the one after, stage 2 the next
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      run(1);
      requestAnimationFrame(() => {
        run(2);
        idle();
      });
    }),
  );
}

export type FireFieldProps = {
  /** τ burned a block over the page's rate window (the flames' height: rate / 0.14, held to 0.6 to 1.4) */
  rate: number;
  /**
   * the hero's text block, from the number to the fuse: the flames bow under its box (a shield ellipse, followed with a
   * ResizeObserver) and the embers dim over it
   */
  shieldRef: RefObject<HTMLElement | null>;
};

/**
 * The hero's fire. Its parent is the hero: position relative (or any containing block), overflow hidden, with the
 * text above this field (a later sibling with position relative and z-index 1).
 */
export default function FireField({ rate, shieldRef }: FireFieldProps) {
  const host = useRef<HTMLDivElement>(null);
  const fire = useRef<HTMLCanvasElement>(null);
  const embers = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const rateNow = useRef(rate);

  useEffect(() => {
    rateNow.current = rate;
    if (engine.current) engine.current.setRate(rate);
  }, [rate]);

  useEffect(() => {
    const h = host.current;
    const f = fire.current;
    const e = embers.current;
    if (!h || !f || !e) return;
    let made: Engine | null = null;
    let idle = 0;
    let timer = 0;
    const go = () => {
      idle = 0;
      timer = 0;
      made = createEngine(h, f, e, () => shieldRef.current, rateNow.current);
      engine.current = made;
      current = made;
    };
    // after the first paint, when idle (Safari has no requestIdleCallback: a short timeout)
    const first = requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(go, { timeout: 1200 });
      else timer = window.setTimeout(go, 120);
    });
    return () => {
      cancelAnimationFrame(first);
      if (idle && typeof window.cancelIdleCallback === "function") window.cancelIdleCallback(idle);
      if (timer) window.clearTimeout(timer);
      if (made) {
        made.destroy();
        if (current === made) current = null;
      }
      engine.current = null;
    };
  }, [shieldRef]);

  return (
    <div ref={host} className="fire-fx" aria-hidden="true">
      <div className="fire-hearth" />
      <canvas ref={fire} id="fire" className="fire-gl" />
      <canvas ref={embers} id="embers" className="fire-embers" />
    </div>
  );
}

// ---------- the engine ----------

type Mode = "gl" | "2d" | "lost" | "none";
type Opt = { stats?: unknown; pin?: unknown };
type FxWindow = Window & { __burnsFx?: true | Opt };

const MAXP = 340;
/** The burst streaks' widths (CSS px) per tint, and their alphas per step. */
const STREAK_W = [1.2, 1, 0.8];
const STREAK_A = [0.16, 0.34, 0.55];
const rgba = (hex: string, a: number) => {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

/** An ember sprite: a radial glow from the ramp, `px` square. */
function sprite(stops: [number, string, number][], px: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const x = c.getContext("2d");
  if (x) {
    const g = x.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, px / 2);
    for (const [at, hex, a] of stops) g.addColorStop(at, rgba(hex, a));
    x.fillStyle = g;
    x.fillRect(0, 0, px, px);
  }
  return c;
}

/**
 * A streak sprite: a soft line in one tint, STREAK_PX wide and 4 times as long, drawn stretched along a spark's path.
 * Textured quads batch like the ember sprites; a path of many stroked segments took the slow path renderer (30 frames
 * a second under SwiftShader at 440 px during a burst, Dec 17 harness).
 */
const STREAK_PX = 4;
function streak(hex: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = STREAK_PX;
  c.height = STREAK_PX * 4;
  const x = c.getContext("2d");
  if (x) {
    const g = x.createLinearGradient(0, 0, STREAK_PX, 0);
    g.addColorStop(0, rgba(hex, 0));
    g.addColorStop(0.3, rgba(hex, 1));
    g.addColorStop(0.7, rgba(hex, 1));
    g.addColorStop(1, rgba(hex, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, STREAK_PX, STREAK_PX * 4);
  }
  return c;
}

function createEngine(host: HTMLDivElement, cvF: HTMLCanvasElement, cvE: HTMLCanvasElement, shieldOf: () => HTMLElement | null, rate0: number): Engine {
  const win = window as FxWindow;
  const opt = win.__burnsFx;
  const opted = opt === true || (typeof opt === "object" && opt !== null);
  const pinAt = opted && typeof opt === "object" ? opt.pin : undefined;
  const pin = typeof pinAt === "number" && Number.isFinite(pinAt) ? Math.max(0, Math.min(FIRE_LEVELS.length - 1, Math.round(pinAt))) : null;
  const mq = typeof win.matchMedia === "function" ? win.matchMedia(REDUCED) : null;
  const sw = win.screen && win.screen.width > 0 ? win.screen.width : win.innerWidth;
  const phone = fireIsPhone(Math.min(win.innerWidth, sw));
  const now = () => performance.now();

  let level = pin !== null ? pin : fireStartLevel(Math.min(win.innerWidth, sw));
  /** the level the fire buffer and octaves are drawn at: the level, or one down in the probe's test second */
  let fireLv = level;
  let gov: FireGov = fireGovStart(level, now());
  let mode: Mode = "none";
  let destroyed = false;
  let ready = false;
  let reduced = !!(mq && mq.matches);
  let onScreen = true;

  // the fire
  let gl: WebGLRenderingContext | null = null;
  let U: Partial<Record<(typeof FIRE_UNIFORMS)[number], WebGLUniformLocation | null>> = {};
  let ctxF: CanvasRenderingContext2D | null = null;
  let field: HeatField | null = null;
  let img: ImageData | null = null;
  let simAcc = 0;
  // the embers
  let ctxE: CanvasRenderingContext2D | null = null;
  let SPR: HTMLCanvasElement[] = [];
  let STK: HTMLCanvasElement[] = [];
  // sizes: the hero (W, H) and the fire's box (FW, FH), CSS px; the buffers
  let W = 0;
  let H = 0;
  let FW = 0;
  let FH = 0;
  let edpr = 1;
  let sh: [number, number, number, number] = [0.5, 1.2, 0.35, 0.3];
  const txt = [0, 0, 0, 0];
  // state
  let heatTo = fireHeat(rate0);
  let heat = heatTo;
  let rate = rate0;
  let T: number = FIRE_STILL.t;
  let flare = 0;
  let fx = 0.5;
  let burst = 0;
  let burstPow = 1;
  let force = false;
  // particles: kind 0 an ambient ember, 1 a burst spark
  const px = new Float32Array(MAXP);
  const py = new Float32Array(MAXP);
  const vx = new Float32Array(MAXP);
  const vy = new Float32Array(MAXP);
  const age = new Float32Array(MAXP);
  const life = new Float32Array(MAXP);
  const size = new Float32Array(MAXP);
  const ph = new Float32Array(MAXP);
  const kind = new Uint8Array(MAXP);
  const bucket = Array.from({ length: 9 }, () => new Uint16Array(MAXP));
  const bucketN = new Int32Array(9);
  let np = 0;
  let emitAcc = 0;
  let embersDirty = false;
  let seed = 0x1f2e3d4c;
  const rnd = () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  // the loop
  let raf = 0;
  let running = false;
  let last = 0;
  let since = 99;
  let acc = 0;
  let fireTick = 0;
  const deltas: number[] = [];
  let I = 1000 / 60;
  // the cost of a drawn frame: its work, then the rendering after it, to a MessageChannel ping (bubbleGovernor pingCost)
  const chan = typeof MessageChannel === "function" ? new MessageChannel() : null;
  let pingWork = 0;
  let pingAt = 0;
  let pingTs = NaN;
  let costReady: number | null = null;
  let lastCost: number | null = null;
  const lastLoop = { ts: NaN, end: 0 };
  if (chan) {
    chan.port1.onmessage = () => {
      if (!pingAt) return;
      costReady = pingCost(pingWork, pingAt, pingTs, now(), lastLoop);
      pingAt = 0;
    };
  }
  const stats = { frames: 0, draws: 0, fireDraws: 0, stillDraws: 0, flares: 0, lost: 0, restored: 0, workMs: 0, levels: [] as [number, number, string][], events: [] as [number, number, string][] };

  // ---------- WebGL ----------
  function buildGL(): boolean {
    const c = gl;
    if (!c || c.isContextLost()) return false;
    try {
      const sh2 = (type: number, src: string) => {
        const s = c.createShader(type);
        if (!s) throw new Error("shader");
        c.shaderSource(s, src);
        c.compileShader(s);
        if (!c.getShaderParameter(s, c.COMPILE_STATUS)) throw new Error(c.getShaderInfoLog(s) || "compile");
        return s;
      };
      const pr = c.createProgram();
      if (!pr) throw new Error("program");
      c.attachShader(pr, sh2(c.VERTEX_SHADER, FIRE_VS));
      c.attachShader(pr, sh2(c.FRAGMENT_SHADER, FIRE_FS));
      c.linkProgram(pr);
      if (!c.getProgramParameter(pr, c.LINK_STATUS)) throw new Error("link");
      c.useProgram(pr);
      const b = c.createBuffer();
      c.bindBuffer(c.ARRAY_BUFFER, b);
      c.bufferData(c.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), c.STATIC_DRAW);
      const loc = c.getAttribLocation(pr, "a");
      c.enableVertexAttribArray(loc);
      c.vertexAttribPointer(loc, 2, c.FLOAT, false, 0, 0);
      U = {};
      for (const k of FIRE_UNIFORMS) U[k] = c.getUniformLocation(pr, k);
      c.clearColor(0, 0, 0, 0);
      return true;
    } catch {
      return false;
    }
  }
  function initGL(): boolean {
    let c: WebGLRenderingContext | null = null;
    try {
      c = cvF.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "low-power" });
    } catch {
      c = null;
    }
    if (!c) return false;
    gl = c;
    return buildGL();
  }
  function drawGL() {
    const c = gl;
    if (!c) return;
    c.viewport(0, 0, cvF.width, cvF.height);
    c.uniform2f(U.uCss ?? null, FW, FH);
    c.uniform1f(U.uT ?? null, T % 3600);
    c.uniform1f(U.uHeat ?? null, heat);
    c.uniform1f(U.uFlare ?? null, flare);
    c.uniform1f(U.uFX ?? null, fx);
    c.uniform1f(U.uOct ?? null, FIRE_LEVELS[fireLv].oct);
    c.uniform1f(U.uUnit ?? null, fireUnit(FW));
    c.uniform1f(U.uBase ?? null, fireBase(FW));
    c.uniform1f(U.uFoot ?? null, FIRE_FOOT);
    c.uniform4f(U.uSh ?? null, sh[0], sh[1], sh[2], sh[3]);
    c.drawArrays(c.TRIANGLE_STRIP, 0, 4);
  }
  const onLost = (e: Event) => {
    e.preventDefault();
    stats.lost++;
    if (mode === "gl") {
      mode = "lost";
      mark();
    }
  };
  const onRestored = () => {
    if (destroyed || !gl) return;
    if (!buildGL()) return;
    stats.restored++;
    mode = "gl";
    sizeFire(true);
    mark();
    if (reduced) still();
    else if (running) gov = fireGovQuiet(gov, now());
    else drawFire(0);
  };

  // ---------- the canvas 2D fallback ----------
  function drawHeat(dt: number, step: boolean) {
    const c = ctxF;
    const f = field;
    if (!c || !f || !img) return;
    f.heatK = heat;
    if (step) {
      simAcc += dt;
      let n = 0;
      while (simAcc >= 1 / 30 && n < 2) {
        simAcc -= 1 / 30;
        heatStep(f, T, 1 / 30);
        n++;
      }
      if (!n) return;
      simAcc = Math.min(simAcc, 1 / 30);
    }
    c.putImageData(img, -1, 0, 1, f.y0, f.gw - 2, f.gh - f.y0);
  }

  // ---------- sizes ----------
  function sizeFire(fresh = false) {
    if (mode === "gl") {
      const s = FIRE_LEVELS[fireLv].scale;
      const w = Math.max(16, Math.round(FW * s));
      const h = Math.max(16, Math.round(FH * s));
      if (fresh || cvF.width !== w || cvF.height !== h) {
        cvF.width = w;
        cvF.height = h;
      }
    } else if (mode === "2d" && ctxF) {
      const cell = heatCell(phone);
      const gw = Math.ceil(Math.max(1, FW) / cell) + 2;
      const gh = Math.ceil(Math.max(1, FH) / cell) + 1;
      if (fresh || !field || field.gw !== gw || field.gh !== gh) {
        field = heatField(FW, FH, cell, heatFloor(FH - FIRE_FOOT) + FIRE_FOOT, 0x2545f491);
        field.heatK = heat;
        cvF.width = field.gw - 2;
        cvF.height = field.gh;
        img = new ImageData(field.rgba as Uint8ClampedArray<ArrayBuffer>, field.gw, field.gh);
        // a warm fire in its first frame, not an empty one
        for (let s = 0; s < 40; s++) heatStep(field, s / 30, 0);
      }
    }
  }
  function sizeEmbers() {
    if (!ctxE) return;
    edpr = emberDpr(win.devicePixelRatio || 1, level);
    const w = Math.max(1, Math.round(W * edpr));
    const h = Math.max(1, Math.round(H * edpr));
    if (cvE.width !== w || cvE.height !== h) {
      cvE.width = w;
      cvE.height = h;
      embersDirty = false;
    }
  }
  /** Reads the boxes; true when the hero or the fire changed size. */
  function layout(): boolean {
    const hr = host.getBoundingClientRect();
    const fr = cvF.getBoundingClientRect();
    const moved = Math.abs(hr.width - W) > 0.5 || Math.abs(hr.height - H) > 0.5 || Math.abs(fr.width - FW) > 0.5 || Math.abs(fr.height - FH) > 0.5;
    W = hr.width;
    H = hr.height;
    FW = fr.width;
    FH = fr.height;
    const el = shieldOf();
    if (el) {
      const r = el.getBoundingClientRect();
      sh = fireShield(fr, r);
      txt[0] = r.left - hr.left - 12;
      txt[1] = r.top - hr.top - 12;
      txt[2] = r.right - hr.left + 12;
      txt[3] = r.bottom - hr.top + 12;
    }
    sizeFire();
    sizeEmbers();
    return moved;
  }
  function applyLevel(l: number) {
    level = l;
    fireLv = fireDrawLevel(gov);
    stats.levels.push([Math.round(now()), l, gov.did]);
    if (stats.levels.length > 40) stats.levels.shift();
    sizeFire();
    sizeEmbers();
    const cap = sparkCap(phone, level);
    if (np > cap) np = cap;
  }

  // ---------- embers and sparks ----------
  function spawn(k: 0 | 1, power: number) {
    if (np >= Math.min(MAXP, sparkCap(phone, level))) return;
    const i = np++;
    kind[i] = k;
    age[i] = 0;
    ph[i] = rnd() * 6.283;
    if (k === 0) {
      px[i] = rnd() * W;
      py[i] = H - FIRE_FOOT - rnd() * (FH - FIRE_FOOT) * 0.35;
      vx[i] = (rnd() - 0.5) * 10;
      vy[i] = -(32 + rnd() * 58);
      life[i] = 3.2 + rnd() * 4.3;
      size[i] = 0.7 + rnd() * 1.5;
    } else {
      px[i] = W * fx + (rnd() - 0.5) * Math.min(W * 0.5, 340);
      py[i] = H - FIRE_FOOT - 20 - rnd() * (FH - FIRE_FOOT) * 0.25;
      vx[i] = (rnd() - 0.5) * 120;
      vy[i] = -(200 + rnd() * 380 * power);
      life[i] = 1.5 + rnd() * 1.9;
      size[i] = 0.9 + rnd() * 1.4;
    }
  }
  function stepParticles(dt: number) {
    if (dt <= 0) return;
    emitAcc += dt * emberRate(phone, heat, level);
    let n = emitAcc | 0;
    emitAcc -= n;
    while (n-- > 0) spawn(0, 1);
    while (burst > 0) {
      spawn(1, burstPow);
      burst--;
    }
    const wind = Math.sin(T * 0.27) * 0.55;
    for (let i = 0; i < np; i++) {
      age[i] += dt;
      if (age[i] >= life[i] || py[i] < -24) {
        np--;
        px[i] = px[np];
        py[i] = py[np];
        vx[i] = vx[np];
        vy[i] = vy[np];
        age[i] = age[np];
        life[i] = life[np];
        size[i] = size[np];
        ph[i] = ph[np];
        kind[i] = kind[np];
        i--;
        continue;
      }
      if (kind[i] === 0) {
        vy[i] += -5 * dt;
        vy[i] *= 1 - 0.12 * dt;
        vx[i] += (Math.sin(T * 1.3 + ph[i]) * 14 + wind * 6) * dt;
        vx[i] *= 1 - 0.8 * dt;
      } else {
        vy[i] -= 14 * dt;
        vx[i] += Math.sin(py[i] * 0.017 + ph[i] + T * 1.6) * 46 * dt;
        vx[i] *= 1 - 1.2 * dt;
      }
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
    }
  }
  function drawParticles() {
    const c = ctxE;
    if (!c) return;
    if (!np && !embersDirty) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cvE.width, cvE.height);
    embersDirty = np > 0;
    if (!np) return;
    c.setTransform(edpr, 0, 0, edpr, 0, 0);
    c.globalCompositeOperation = "lighter";
    const topFade = H * 0.3;
    bucketN.fill(0);
    for (let i = 0; i < np; i++) {
      const x = px[i];
      const y = py[i];
      const dim = x > txt[0] && x < txt[2] && y > txt[1] && y < txt[3] ? 0.3 : 1;
      if (kind[i] === 0) {
        const r = 1 - age[i] / life[i];
        const tmp = r * 0.92;
        const s = SPR[tmp > 0.72 ? 0 : tmp > 0.48 ? 1 : tmp > 0.24 ? 2 : 3];
        const fade = Math.min(1, age[i] / 0.35) * Math.min(1, r * 2.2) * Math.min(1, Math.max(0, y) / topFade);
        const al = fade * (0.72 + 0.28 * Math.sin(T * 13 + ph[i] * 3)) * dim;
        if (al <= 0.01 || !s) continue;
        const d = size[i] * 6.5;
        c.globalAlpha = al > 1 ? 1 : al;
        c.drawImage(s, x - d / 2, y - d / 2, d, d);
      } else {
        const a = age[i] / life[i];
        const al = (1 - a) * (a < 0.08 ? a / 0.08 : 1) * dim;
        const tint = a < 0.3 ? 0 : a < 0.62 ? 1 : 2;
        const k = tint * 3 + (al > 0.66 ? 2 : al > 0.3 ? 1 : 0);
        bucket[k][bucketN[k]++] = i;
        const s = SPR[tint];
        if (!s) continue;
        c.globalAlpha = al * 0.7;
        const r = size[i] * (a < 0.35 ? 4 : 2.8);
        c.drawImage(s, x - r, y - r, r * 2, r * 2);
      }
    }
    // the burst's streaks: from each spark back along its path (0.014 s of it), the streak sprite of its tint turned and
    // stretched onto it; widths by tint and alphas in three steps, as the prototype's nine strokes
    for (let k = 0; k < 9; k++) {
      const n = bucketN[k];
      const st = STK[(k / 3) | 0];
      if (!n || !st) continue;
      // the sprite's soft edges take 0.6 of its width: drawn 1 / 0.6 as wide, its core is the line's width
      const wq = STREAK_W[(k / 3) | 0] / 0.6 / STREAK_PX;
      c.globalAlpha = STREAK_A[k % 3];
      const q = bucket[k];
      for (let j = 0; j < n; j++) {
        const i = q[j];
        const dx = -vx[i] * 0.014;
        const dy = -vy[i] * 0.014;
        const L = Math.hypot(dx, dy);
        if (L < 0.5) continue;
        const ux = dx / L;
        const uy = dy / L;
        const lq = L / (STREAK_PX * 4);
        // sprite x across the path (n = (-uy, ux)), sprite y along it, centred on the spark
        c.setTransform(-uy * wq * edpr, ux * wq * edpr, ux * lq * edpr, uy * lq * edpr, (px[i] + uy * wq * STREAK_PX * 0.5) * edpr, (py[i] - ux * wq * STREAK_PX * 0.5) * edpr);
        c.drawImage(st, 0, 0);
      }
    }
    c.setTransform(edpr, 0, 0, edpr, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }
  function clearEmbers() {
    np = 0;
    if (!ctxE) return;
    ctxE.setTransform(1, 0, 0, 1, 0, 0);
    ctxE.clearRect(0, 0, cvE.width, cvE.height);
    embersDirty = false;
  }

  // ---------- frames ----------
  function drawFire(dt: number) {
    if (mode === "gl") drawGL();
    else if (mode === "2d") drawHeat(dt, dt > 0);
    else return;
    stats.fireDraws++;
  }
  function frame(ts: number) {
    raf = 0;
    if (!running) return;
    raf = requestAnimationFrame(frame);
    stats.frames++;
    const dtMs = last ? ts - last : 0;
    last = ts;
    if (dtMs > 0) {
      deltas.push(dtMs);
      if (deltas.length > 16) deltas.shift();
      I = frameInterval(deltas);
      acc += dtMs;
    }
    since++;
    let drew = false;
    let work = 0;
    if (force || since >= fireDrawEvery(I)) {
      since = 0;
      const t0 = now();
      const dt = Math.min(acc, 100) / 1000;
      acc = 0;
      T += dt;
      heat += (heatTo - heat) * (1 - Math.exp(-dt / 1.5));
      flare = flareDecay(flare, dt);
      const half = pin !== null ? FIRE_LEVELS[level].half : fireHalf(gov);
      // a block's flare draws in this frame whatever the cadence
      if (force || !half || (fireTick++ & 1) === 0) drawFire(dt);
      force = false;
      stepParticles(dt);
      drawParticles();
      work = now() - t0;
      stats.draws++;
      stats.workMs += work;
      drew = true;
    }
    if (pin === null) {
      if (drew) {
        if (chan) {
          if (!pingAt) {
            pingWork = work;
            pingAt = now();
            pingTs = ts;
            chan.port2.postMessage(0);
          }
        } else costReady = work;
      }
      if (costReady !== null) lastCost = costReady;
      const was = gov.level;
      gov = fireGovFrame(gov, { t: ts, dt: dtMs, I, cost: costReady, drawn: drew });
      costReady = null;
      if (gov.did && opted) {
        const sl = gov.last ? Math.round(gov.last.slow * 100) / 100 : -1;
        stats.events.push([Math.round(ts), gov.level, `${gov.did} ${sl} ${Math.round(gov.probeLate * 100) / 100}`]);
        if (stats.events.length > 40) stats.events.shift();
      }
      if (gov.level !== was) applyLevel(gov.level);
      else if (fireDrawLevel(gov) !== fireLv) {
        // the probe's test second, and back
        fireLv = fireDrawLevel(gov);
        sizeFire();
      }
    }
    lastLoop.ts = ts;
    lastLoop.end = now();
  }
  function start() {
    if (running) return;
    running = true;
    last = 0;
    since = 99;
    acc = 0;
    deltas.length = 0;
    if (pin === null) gov = fireGovQuiet(gov, now());
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (!running) return;
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }
  /** Reduced motion: one still frame at a fixed time and the current heat, no embers, no flare; then nothing. */
  function still() {
    stop();
    flare = 0;
    burst = 0;
    clearEmbers();
    if (mode === "gl") {
      const t = T;
      T = FIRE_STILL.t;
      drawGL();
      T = t;
    } else if (mode === "2d" && field && ctxF && img) {
      field.heatK = heat;
      heatStill(field, FIRE_STILL.fallbackSteps);
      ctxF.putImageData(img, -1, 0, 1, field.y0, field.gw - 2, field.gh - field.y0);
    } else return;
    stats.stillDraws++;
  }
  function mark() {
    host.setAttribute("data-fire", mode);
    if (reduced) host.setAttribute("data-still", "");
    else host.removeAttribute("data-still");
  }
  function sync() {
    if (!ready || destroyed) return;
    if (reduced) {
      if (running || !stats.stillDraws) still();
      return;
    }
    if (onScreen && !document.hidden && ctxE) start();
    else stop();
  }

  // ---------- observers ----------
  const onVis = () => sync();
  const onMq = () => {
    reduced = !!(mq && mq.matches);
    mark();
    if (reduced) still();
    else {
      stats.stillDraws = 0;
      sync();
    }
  };
  let io: IntersectionObserver | null = null;
  let ro: ResizeObserver | null = null;
  let rz = 0;

  function init() {
    if (destroyed) return;
    try {
      ctxE = cvE.getContext("2d");
    } catch {
      ctxE = null;
    }
    mode = initGL() ? "gl" : (() => {
      try {
        ctxF = cvF.getContext("2d");
      } catch {
        ctxF = null;
      }
      return ctxF ? "2d" : "none";
    })();
    if (mode === "gl") {
      cvF.addEventListener("webglcontextlost", onLost);
      cvF.addEventListener("webglcontextrestored", onRestored);
    }
    const R = FIRE_RAMP;
    SPR = [
      sprite([[0, R[8], 1], [0.16, R[7], 1], [0.36, R[6], 0.5], [1, R[6], 0]], 32),
      sprite([[0, R[7], 1], [0.18, R[6], 0.95], [0.4, R[5], 0.42], [1, R[5], 0]], 32),
      sprite([[0, R[6], 1], [0.2, R[5], 0.85], [0.44, R[4], 0.32], [1, R[4], 0]], 32),
      sprite([[0, R[4], 1], [0.24, R[3], 0.55], [1, R[2], 0]], 32),
    ];
    STK = SPARK_TINTS.map(streak);
    layout();
    ready = true;
    stats.levels.push([Math.round(now()), level, "start"]);
    if (reduced) still();
    else drawFire(0);
    mark();
    if (typeof IntersectionObserver === "function") {
      io = new IntersectionObserver(
        (es) => {
          onScreen = es[es.length - 1].isIntersecting;
          sync();
        },
        { rootMargin: "64px" },
      );
      io.observe(host);
    }
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(() => {
        if (rz) return;
        rz = requestAnimationFrame(() => {
          rz = 0;
          if (destroyed) return;
          const moved = layout();
          if (moved && pin === null) gov = fireGovQuiet(gov, now());
          if (reduced) {
            if (moved) still();
          } else if (!running && moved) drawFire(0);
        });
      });
      ro.observe(host);
      const el = shieldOf();
      if (el) ro.observe(el);
    }
    document.addEventListener("visibilitychange", onVis);
    if (mq) mq.addEventListener("change", onMq);
    sync();
  }

  if (opted) {
    win.__burnsFx = {
      pin,
      stats: () => ({
        ...stats,
        levels: stats.levels.slice(),
        events: stats.events.slice(),
        mode,
        level,
        running,
        reduced,
        onScreen,
        phone,
        particles: np,
        interval: I,
        gov: gov.last,
        did: gov.did,
        probing: gov.probing,
        drawLevel: fireLv,
        fails: gov.fails.slice(),
        cost: lastCost,
        heat,
        flare,
        shield: sh.slice(),
        text: txt.slice(),
        fire: [cvF.width, cvF.height, FW, FH],
        embers: [cvE.width, cvE.height, edpr],
      }),
    };
  }

  init();

  return {
    setRate(r: number) {
      if (!Number.isFinite(r)) return;
      rate = r;
      heatTo = fireHeat(r);
      if (!running) heat = heatTo;
    },
    flare(step: number) {
      if (destroyed || reduced || !running) return;
      stats.flares++;
      flare = flareAmount(step, rate);
      fx = flareX(rnd());
      if (mode === "2d" && field) heatFlare(field, flare, fx);
      // the burst is half at levels 0 and 1, and none (the glow only) while a level is tested or the frames are slow
      burst = pin === null && burstSkip(gov) ? 0 : burstCount(step, rate, phone, level);
      burstPow = burstPower(step, rate);
      force = true;
    },
    destroy() {
      destroyed = true;
      stop();
      if (rz) cancelAnimationFrame(rz);
      if (io) io.disconnect();
      if (ro) ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      if (mq) mq.removeEventListener("change", onMq);
      cvF.removeEventListener("webglcontextlost", onLost);
      cvF.removeEventListener("webglcontextrestored", onRestored);
      if (chan) chan.port1.onmessage = null;
      host.removeAttribute("data-fire");
      host.removeAttribute("data-still");
      if (opted) win.__burnsFx = opt;
    },
  };
}

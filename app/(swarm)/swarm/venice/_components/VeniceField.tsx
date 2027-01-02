"use client";

import { useEffect, useRef, type RefObject } from "react";
import { fireDrawEvery, fireDrawLevel, fireGovFrame, fireGovQuiet, fireGovStart, fireHalf, fireStartLevel, frameInterval, pingCost } from "@/lib/hub/charts/fireGovernor";
import { fireShield } from "@/lib/hub/charts/shield";
import { VENICE_FS, VENICE_LEVELS, VENICE_RINGS, VENICE_RING_S, VENICE_STILL_T, VENICE_UNIFORMS, VENICE_VS, veniceHeat, veniceUnit, veniceWater } from "@/lib/hub/charts/veniceShader";

// The Venice page's art behind the headline (Dec 28, 2026): the fire on the lagoon of veniceShader.ts, aria-hidden. It
// starts after the first paint, when the browser is idle; until then, without JavaScript or WebGL and after a lost
// context, the glow in venice.css (.gh-glow) stands alone. The burns page's governor sets its quality from the real frame
// rate; it stops off screen and in a hidden tab, and under reduced motion draws one still frame. Each burn (`drops`)
// falls into the water: a ring, and the flames over it flare. The canvas takes no pointer.

type Uniforms = Partial<Record<string, WebGLUniformLocation | null>>;
type Engine = { drop(size: number): void; end(): void };

export default function VeniceField({ drops, size, words }: { drops: number; size: number; words: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  useEffect(() => {
    if (drops) engine.current?.drop(size);
  }, [drops, size]);
  useEffect(() => {
    let idle = 0;
    let timer = 0;
    const go = () => {
      if (canvas.current) engine.current = start(canvas.current, () => words.current);
    };
    const first = requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(go, { timeout: 1200 });
      else timer = window.setTimeout(go, 120);
    });
    return () => {
      cancelAnimationFrame(first);
      if (idle) window.cancelIdleCallback?.(idle);
      clearTimeout(timer);
      engine.current?.end();
      engine.current = null;
    };
  }, [words]);
  return <canvas ref={canvas} className="gh-art" aria-hidden="true" />;
}

function start(cv: HTMLCanvasElement, wordsOf: () => HTMLElement | null): Engine | null {
  const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const now = () => performance.now();
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let U: Uniforms = {};
  let W = 0;
  let H = 0;
  let heat = 0.6;
  let shield: readonly number[] = [0.5, 1.2, 0.35, 0.3];
  let gov = fireGovStart(fireStartLevel(window.innerWidth), now());
  let level = fireDrawLevel(gov);
  let T = VENICE_STILL_T;
  let onScreen = true;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let since = 99;
  let odd = 0;
  let slot = 0;
  let side = 1;
  const gaps: number[] = [];
  /** The rings: x (0 to 1), depth, when it fell (T), size. */
  const rings = Array.from({ length: VENICE_RINGS }, () => [0.5, 0.4, -99, 0]);
  const wire = new Float32Array(VENICE_RINGS * 4);

  // a drawn frame's cost, to a message that arrives once its rendering is done (frameTiming.ts pingCost)
  const chan = new MessageChannel();
  const loop = { ts: NaN, end: 0 };
  let ping: { work: number; at: number; ts: number } | null = null;
  let cost: number | null = null;
  chan.port1.onmessage = () => {
    if (ping) cost = pingCost(ping.work, ping.at, ping.ts, now(), loop);
    ping = null;
  };

  function build(): boolean {
    const p = gl!.createProgram();
    if (!p) return false;
    for (const [type, src] of [[gl!.VERTEX_SHADER, VENICE_VS], [gl!.FRAGMENT_SHADER, VENICE_FS]] as const) {
      const s = gl!.createShader(type);
      if (!s) return false;
      gl!.shaderSource(s, src);
      gl!.compileShader(s);
      gl!.attachShader(p, s);
    }
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) return false;
    gl!.useProgram(p);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, gl!.createBuffer());
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl!.STATIC_DRAW);
    const a = gl!.getAttribLocation(p, "a");
    gl!.enableVertexAttribArray(a);
    gl!.vertexAttribPointer(a, 2, gl!.FLOAT, false, 0, 0);
    U = Object.fromEntries(VENICE_UNIFORMS.map((k) => [k, gl!.getUniformLocation(p, k)]));
    return true;
  }
  function size() {
    const k = VENICE_LEVELS[level].scale;
    const w = Math.max(16, Math.round(W * k));
    const h = Math.max(16, Math.round(H * k));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
  }
  function draw(still = false) {
    if (gl!.isContextLost()) return;
    gl!.viewport(0, 0, cv.width, cv.height);
    gl!.uniform2f(U.uCss ?? null, W, H);
    gl!.uniform1f(U.uT ?? null, still ? VENICE_STILL_T : T % 3600);
    gl!.uniform1f(U.uHeat ?? null, heat);
    gl!.uniform1f(U.uOct ?? null, VENICE_LEVELS[level].oct);
    gl!.uniform1f(U.uUnit ?? null, veniceUnit(W));
    gl!.uniform1f(U.uWater ?? null, veniceWater(H, W));
    gl!.uniform4f(U.uSh ?? null, shield[0], shield[1], shield[2], shield[3]);
    rings.forEach(([x, depth, at, s], i) => {
      const age = still ? -1 : T - at;
      wire.set([x * W, depth, age >= 0 && age < VENICE_RING_S ? age : -1, s], i * 4);
    });
    gl!.uniform4fv(U.uR ?? null, wire);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
  }
  function measure() {
    const box = cv.getBoundingClientRect();
    const text = wordsOf()?.getBoundingClientRect();
    W = box.width;
    H = box.height;
    if (text) {
      const s = fireShield(box, text);
      // tighter than the burns page's: the flames may stand up beside the words
      shield = [s[0], s[1], s[2] * 0.9, s[3] * 0.86];
      heat = veniceHeat(H, box.bottom - text.bottom, W);
    }
    size();
  }
  /** A burn falls in: left and right of the middle in turn, clear of the ring before it. */
  function fall(s: number, at = T) {
    side = -side;
    rings[slot] = [0.5 + side * (0.08 + Math.random() * 0.3), 0.26 + Math.random() * 0.3, at, s];
    slot = (slot + 1) % VENICE_RINGS;
  }
  function frame(ts: number) {
    raf = requestAnimationFrame(frame);
    const gap = last ? ts - last : 0;
    last = ts;
    if (gap > 0) {
      gaps.push(gap);
      if (gaps.length > 16) gaps.shift();
      acc += gap;
    }
    const I = frameInterval(gaps);
    const drawn = ++since >= fireDrawEvery(I);
    if (drawn) {
      since = 0;
      const t0 = now();
      T += Math.min(acc, 100) / 1000;
      acc = 0;
      if (!fireHalf(gov) || (odd ^= 1)) draw();
      if (!ping) {
        ping = { work: now() - t0, at: now(), ts };
        chan.port2.postMessage(0);
      }
    }
    gov = fireGovFrame(gov, { t: ts, dt: gap, I, cost, drawn });
    cost = null;
    if (fireDrawLevel(gov) !== level) {
      level = fireDrawLevel(gov);
      size();
      draw();
    }
    loop.ts = ts;
    loop.end = now();
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }
  /** Runs, stops or draws the one still frame, as the page now stands. */
  function sync() {
    const run = !mq.matches && onScreen && !document.hidden && !gl!.isContextLost();
    if (run && !raf) {
      last = 0;
      acc = 0;
      gaps.length = 0;
      gov = fireGovQuiet(gov, now());
      raf = requestAnimationFrame(frame);
    } else if (!run) {
      stop();
      if (mq.matches) draw(true);
    }
  }
  const lost = (e: Event) => {
    e.preventDefault();
    stop();
    cv.removeAttribute("data-on");
  };
  const back = () => {
    if (!build()) return;
    cv.setAttribute("data-on", "");
    sync();
  };
  if (!build()) return null;
  measure();
  // one at the start
  fall(0.8, T + 0.5);
  draw(mq.matches);
  cv.setAttribute("data-on", "");
  const io = new IntersectionObserver((es) => {
    onScreen = es[es.length - 1].isIntersecting;
    sync();
  });
  io.observe(cv);
  const ro = new ResizeObserver(() => {
    measure();
    draw(mq.matches);
    gov = fireGovQuiet(gov, now());
  });
  ro.observe(cv);
  const text = wordsOf();
  if (text) ro.observe(text);
  cv.addEventListener("webglcontextlost", lost);
  cv.addEventListener("webglcontextrestored", back);
  document.addEventListener("visibilitychange", sync);
  mq.addEventListener("change", sync);
  sync();
  return {
    drop(s) {
      if (raf) fall(s);
    },
    end() {
      stop();
      io.disconnect();
      ro.disconnect();
      cv.removeEventListener("webglcontextlost", lost);
      cv.removeEventListener("webglcontextrestored", back);
      document.removeEventListener("visibilitychange", sync);
      mq.removeEventListener("change", sync);
      chan.port1.onmessage = null;
      chan.port1.close();
      cv.removeAttribute("data-on");
    },
  };
}

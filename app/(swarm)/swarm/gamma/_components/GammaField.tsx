"use client";

import { useEffect, useRef, type RefObject } from "react";
import { fireDrawEvery, fireDrawLevel, fireGovFrame, fireGovQuiet, fireGovStart, fireHalf, fireStartLevel, frameInterval, pingCost } from "@/lib/hub/charts/fireGovernor";
import { GAMMA_FS, GAMMA_LEVELS, GAMMA_STILL_T, GAMMA_TAPS, GAMMA_UNIFORMS, GAMMA_VS, gammaCam, gammaFloor, gammaScale } from "@/lib/hub/charts/gammaShader";
import { fireShield } from "@/lib/hub/charts/shield";

// The gamma page's art behind the headline (Dec 21, 2026): the core and its floor of gammaShader.ts, aria-hidden. It
// starts after the first paint, when the browser is idle; until then, without JavaScript or WebGL and after a lost
// context, the glow in gamma.css (.gh-glow) stands alone. The burns page's governor sets its quality from the real frame
// rate; it stops off screen and in a hidden tab, and under reduced motion draws one still frame. A new block
// and more gamma bought send a tall ring over the floor, as does the start; a touch or a click on the floor sends one
// from where it fell. The canvas itself takes no pointer: the headline's section hears it, and a scroll that starts there
// still scrolls.

type Uniforms = Partial<Record<(typeof GAMMA_UNIFORMS)[number], WebGLUniformLocation | null>>;
type Engine = { ring(): void; glow(v: number): void; end(): void };

export default function GammaField({ block, bought, glow, words }: { block: number; bought: number; glow: number; words: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const seen = useRef({ block, bought, glow });
  useEffect(() => {
    // the first block heard is no news: the start's own ring is on its way
    const more = bought > seen.current.bought || (seen.current.block > 0 && block > seen.current.block);
    seen.current = { block: Math.max(block, seen.current.block), bought, glow };
    engine.current?.glow(glow);
    if (more) engine.current?.ring();
  }, [block, bought, glow]);
  useEffect(() => {
    let idle = 0;
    let timer = 0;
    const go = () => {
      if (canvas.current) engine.current = start(canvas.current, () => words.current, seen.current.glow);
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

function start(cv: HTMLCanvasElement, wordsOf: () => HTMLElement | null, glow0: number): Engine | null {
  const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const now = () => performance.now();
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let U: Uniforms = {};
  let W = 0;
  let H = 0;
  let cam = gammaCam(1, 0);
  let shield: readonly number[] = [0.5, 1.2, 0.35, 0.3];
  let gov = fireGovStart(fireStartLevel(window.innerWidth), now());
  let level = fireDrawLevel(gov);
  let T = GAMMA_STILL_T;
  let ringAt = GAMMA_STILL_T + 0.4;
  /** the last touches: where on the floor, and when */
  const taps = Array.from({ length: GAMMA_TAPS }, () => ({ x: 0, z: 0, at: -99 }));
  let tapped = 0;
  let glow = glow0;
  let glowTo = glow0;
  let onScreen = true;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let since = 99;
  let odd = 0;
  const gaps: number[] = [];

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
    for (const [type, src] of [[gl!.VERTEX_SHADER, GAMMA_VS], [gl!.FRAGMENT_SHADER, GAMMA_FS]] as const) {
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
    U = Object.fromEntries(GAMMA_UNIFORMS.map((k) => [k, gl!.getUniformLocation(p, k)]));
    return true;
  }
  function size() {
    const k = gammaScale(level, W, window.devicePixelRatio);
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
    gl!.uniform1f(U.uT ?? null, still ? GAMMA_STILL_T : T % 3600);
    gl!.uniform1f(U.uGlow ?? null, glow);
    gl!.uniform1f(U.uPulse ?? null, still || T < ringAt ? 99 : T - ringAt);
    gl!.uniform3fv(U.uTap ?? null, taps.flatMap((k) => [k.x, k.z, still ? 99 : Math.min(99, T - k.at)]));
    gl!.uniform1f(U.uSteps ?? null, GAMMA_LEVELS[level].steps);
    gl!.uniform4f(U.uCam ?? null, ...cam);
    gl!.uniform4f(U.uSh ?? null, shield[0], shield[1], shield[2], shield[3]);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
  }
  function measure() {
    const box = cv.getBoundingClientRect();
    const text = wordsOf()?.getBoundingClientRect();
    W = box.width;
    H = box.height;
    if (text) {
      shield = fireShield(box, text);
      cam = gammaCam(W, box.bottom - text.bottom);
    }
    size();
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
      const dt = Math.min(acc, 100) / 1000;
      acc = 0;
      T += dt;
      glow += (glowTo - glow) * (1 - Math.exp(-dt / 1.5));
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
  /** A touch under the words: a ring from there. */
  const touch = (e: PointerEvent) => {
    if (!raf) return;
    const box = cv.getBoundingClientRect();
    const y = box.bottom - e.clientY;
    if (y < 0 || e.clientY < (wordsOf()?.getBoundingClientRect().bottom ?? 0)) return;
    const [x, z] = gammaFloor(cam, e.clientX - box.left - box.width / 2, y);
    taps[tapped++ % GAMMA_TAPS] = { x, z, at: T };
  };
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
  const section = cv.parentElement;
  section?.addEventListener("pointerdown", touch, { passive: true });
  cv.addEventListener("webglcontextlost", lost);
  cv.addEventListener("webglcontextrestored", back);
  document.addEventListener("visibilitychange", sync);
  mq.addEventListener("change", sync);
  sync();
  return {
    ring() {
      ringAt = T;
    },
    glow(v) {
      glowTo = v;
    },
    end() {
      stop();
      io.disconnect();
      ro.disconnect();
      section?.removeEventListener("pointerdown", touch);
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

"use client";

import { useEffect, useRef, type RefObject } from "react";
import { fireDrawEvery, fireDrawLevel, fireGovFrame, fireGovQuiet, fireGovStart, fireHalf, fireStartLevel, frameInterval, pingCost } from "@/lib/hub/charts/fireGovernor";
import { CANDLE_ATTRS, CANDLE_FS, CANDLE_UNIFORMS, CANDLE_VS, GROUND_FS, GROUND_UNIFORMS, GROUND_VS, PRICE_STILL_T, priceScale, priceScene, type PriceScene } from "@/lib/hub/charts/priceArt";
import { fireShield } from "@/lib/hub/charts/shield";
import type { ArtBar } from "@/lib/hub/taoPrice";

// The price page's art behind the headline (Dec 28, 2026): the river of TAO's daily candles of priceArt.ts, aria-hidden.
// As the gamma page's (GammaField.tsx): it starts after the first paint, when the browser is idle; until then, without
// JavaScript or WebGL and after a lost context, the glow in price.css (.gh-glow) stands alone. The burns page's governor
// sets its quality from the real frame rate; it stops off screen and in a hidden tab, and under reduced motion draws one
// still frame. The light runs down the river once at the start; when the price moves (`usd`), today's candle follows it
// and a ring runs out over the floor. The canvas takes no pointer.

type Spots = Record<string, WebGLUniformLocation | null>;
type Engine = { price(usd: number, up: boolean): void; end(): void };

/** The bars with today's at the price now. */
const withNow = (bars: readonly ArtBar[], usd: number): ArtBar[] => bars.map((b, i): ArtBar => (i === bars.length - 1 ? [b[0], Math.max(b[1], usd), Math.min(b[2], usd), usd] : b));

export default function PriceField({ bars, usd, up, words }: { bars: readonly ArtBar[]; usd: number; up: boolean; words: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const now = useRef({ bars, usd, up });
  useEffect(() => {
    now.current = { bars, usd, up };
    engine.current?.price(usd, up);
  }, [bars, usd, up]);
  useEffect(() => {
    let idle = 0;
    let timer = 0;
    const go = () => {
      if (canvas.current) engine.current = start(canvas.current, () => words.current, now.current.bars, now.current.usd, now.current.up);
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

function start(cv: HTMLCanvasElement, wordsOf: () => HTMLElement | null, bars: readonly ArtBar[], usd0: number, up0: boolean): Engine | null {
  const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const now = () => performance.now();
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  type Program = { p: WebGLProgram; u: Spots; at: number[] };
  let ground: Program | null = null;
  let candles: Program | null = null;
  let quad: WebGLBuffer | null = null;
  let buffer: WebGLBuffer | null = null;
  let W = 0;
  let H = 0;
  let below = 0;
  let scene: PriceScene = priceScene(bars, 1, 0);
  let shield: readonly number[] = [0.5, 1.2, 0.35, 0.3];
  let gov = fireGovStart(fireStartLevel(window.innerWidth), now());
  let level = fireDrawLevel(gov);
  // time since the start, the price the art stands at, and when it last moved
  let T = 0;
  let tickAt = -99;
  let usd = usd0;
  let usdTo = usd0;
  let up = up0 ? 1 : 0;
  let upTo = up;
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

  function link(vs: string, fs: string, uniforms: readonly string[], attrs: readonly string[]): Program | null {
    const p = gl!.createProgram();
    if (!p) return null;
    for (const [type, src] of [[gl!.VERTEX_SHADER, vs], [gl!.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl!.createShader(type);
      if (!sh) return null;
      gl!.shaderSource(sh, src);
      gl!.compileShader(sh);
      gl!.attachShader(p, sh);
    }
    gl!.linkProgram(p);
    if (!gl!.getProgramParameter(p, gl!.LINK_STATUS)) return null;
    return { p, u: Object.fromEntries(uniforms.map((k) => [k, gl!.getUniformLocation(p, k)])), at: attrs.map((k) => gl!.getAttribLocation(p, k)) };
  }
  function build(): boolean {
    ground = link(GROUND_VS, GROUND_FS, GROUND_UNIFORMS, ["a"]);
    candles = link(CANDLE_VS, CANDLE_FS, CANDLE_UNIFORMS, CANDLE_ATTRS.map(([k]) => k));
    if (!ground || !candles) return false;
    quad = gl!.createBuffer();
    gl!.bindBuffer(gl!.ARRAY_BUFFER, quad);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl!.STATIC_DRAW);
    buffer = gl!.createBuffer();
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
    return true;
  }
  /** The candles' places and heights into their buffer: on a new size, and while today's moves. */
  function lay() {
    scene = priceScene(withNow(bars, usd), W, below);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffer);
    gl!.bufferData(gl!.ARRAY_BUFFER, scene.data, gl!.DYNAMIC_DRAW);
  }
  function size() {
    const k = priceScale(level, W, window.devicePixelRatio);
    const w = Math.max(16, Math.round(W * k));
    const h = Math.max(16, Math.round(H * k));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
  }
  function bind(pr: Program, buf: WebGLBuffer | null, sizes: readonly number[]) {
    gl!.useProgram(pr.p);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buf);
    const stride = sizes.reduce((a, b) => a + b, 0) * 4;
    let off = 0;
    pr.at.forEach((a, i) => {
      if (a >= 0) {
        gl!.enableVertexAttribArray(a);
        gl!.vertexAttribPointer(a, sizes[i], gl!.FLOAT, false, stride, off);
      }
      off += sizes[i] * 4;
    });
    gl!.uniform2f(pr.u.uCss, W, H);
    gl!.uniform4f(pr.u.uSh, shield[0], shield[1], shield[2], shield[3]);
    gl!.uniform1f(pr.u.uTick, T - tickAt);
  }
  function draw(still = false) {
    if (gl!.isContextLost() || !ground || !candles) return;
    const t = still ? PRICE_STILL_T : T;
    gl!.viewport(0, 0, cv.width, cv.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    bind(ground, quad, [2]);
    gl!.uniform1f(ground.u.uT, t % 3600);
    gl!.uniform3f(ground.u.uNow, scene.now[0], scene.now[1], scene.now[2]);
    gl!.uniform1f(ground.u.uSky, scene.sky);
    gl!.uniform1f(ground.u.uUp, up);
    gl!.uniform1f(ground.u.uGlow, still ? 1 : Math.min(1, 0.35 + t * 0.4));
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    bind(candles, buffer, CANDLE_ATTRS.map(([, n]) => n));
    gl!.uniform1f(candles.u.uIn, t);
    gl!.uniform1f(candles.u.uPx, W / Math.max(1, cv.width));
    gl!.drawArrays(gl!.TRIANGLES, 0, scene.corners);
    rest(candles);
  }
  /** The next draw's first program has one attribute: the others must not stay on. */
  function rest(pr: Program) {
    pr.at.forEach((a) => a >= 0 && gl!.disableVertexAttribArray(a));
  }
  function measure() {
    const box = cv.getBoundingClientRect();
    const text = wordsOf()?.getBoundingClientRect();
    W = box.width;
    H = box.height;
    if (text) {
      shield = fireShield(box, text);
      below = box.bottom - text.bottom;
    }
    size();
    lay();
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
      up += (upTo - up) * (1 - Math.exp(-dt / 0.9));
      if (usd !== usdTo) {
        usd = Math.abs(usdTo - usd) < usdTo * 1e-6 ? usdTo : usd + (usdTo - usd) * (1 - Math.exp(-dt / 0.25));
        lay();
      }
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
    lay();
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
  cv.addEventListener("webglcontextlost", lost);
  cv.addEventListener("webglcontextrestored", back);
  document.addEventListener("visibilitychange", sync);
  mq.addEventListener("change", sync);
  sync();
  return {
    price(v, isUp) {
      upTo = isUp ? 1 : 0;
      if (v === usdTo) return;
      usdTo = v;
      // the first light is still coming down the river: no ring over it
      if (T > 3 && raf) tickAt = T;
      if (!raf) {
        usd = v;
        up = upTo;
        lay();
        draw(mq.matches);
      }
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

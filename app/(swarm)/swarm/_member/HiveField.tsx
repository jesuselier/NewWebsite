"use client";

import { useEffect, useRef } from "react";
import { fireDrawEvery, fireDrawLevel, fireGovFrame, fireGovQuiet, fireGovStart, fireHalf, fireStartLevel, frameInterval, pingCost } from "@/lib/hub/charts/fireGovernor";
import { HIVE_BOTTOM, HIVE_BOX, HIVE_FS, HIVE_IMAGE, HIVE_SCALE, HIVE_STILL_T, HIVE_TAIL, HIVE_TOP, HIVE_UNIFORMS, HIVE_VS, HiveSparks, hiveTable, SPARK_FS, SPARK_VS } from "@/lib/hub/charts/hiveShader";

// Draws hiveShader.ts, aria-hidden, over the plain drawing in member.css (.mp-mark), which stands alone without JavaScript
// or WebGL. As the gamma page's art (GammaField.tsx): it starts after the first paint, the burns page's governor sets its
// quality from the real frame rate, it stops off screen and in a hidden tab, and under reduced motion draws one still.

type Names = (typeof HIVE_UNIFORMS)[number];
type Program = { p: WebGLProgram; u: Partial<Record<Names, WebGLUniformLocation | null>>; a: number };

export default function HiveField() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current;
    let end: (() => void) | null = null;
    let gone = false;
    const img = new Image();
    img.src = HIVE_IMAGE;
    img.decode().then(
      () => {
        if (!gone && cv) end = start(cv, img);
      },
      () => {},
    );
    return () => {
      gone = true;
      end?.();
    };
  }, []);
  return <canvas ref={canvas} className="mp-hive" aria-hidden="true" />;
}

function start(cv: HTMLCanvasElement, img: HTMLImageElement): (() => void) | null {
  const got = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!got) return null;
  const gl = got;
  const now = () => performance.now();
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let tiles: Program | null = null;
  let dots: Program | null = null;
  let quad: WebGLBuffer | null = null;
  let points: WebGLBuffer | null = null;
  let sparks: HiveSparks | null = null;
  let count = 0;
  let W = 0;
  let H = 0;
  let gov = fireGovStart(fireStartLevel(window.innerWidth), now());
  let level = fireDrawLevel(gov);
  let T = HIVE_STILL_T;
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

  function program(vs: string, fs: string): Program | null {
    const p = gl.createProgram();
    if (!p) return null;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return { p, u: Object.fromEntries(HIVE_UNIFORMS.map((k) => [k, gl.getUniformLocation(p, k)])), a: gl.getAttribLocation(p, "a") };
  }
  function texture(unit: number, min: number, mag: number) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  function build(): boolean {
    tiles = program(HIVE_VS, HIVE_FS);
    dots = program(SPARK_VS, SPARK_FS);
    if (!tiles || !dots) return false;
    quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    points = gl.createBuffer();
    texture(0, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    texture(1, gl.NEAREST, gl.NEAREST);
    W = 0;
    return true;
  }
  function size() {
    const k = Math.min(window.devicePixelRatio || 1, HIVE_SCALE[level]);
    const w = Math.max(16, Math.round(W * k));
    const h = Math.max(16, Math.round(H * k));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
  }
  function measure() {
    const w = cv.clientWidth;
    H = cv.clientHeight;
    if (w && H && w !== W) {
      W = w;
      const half = (w / 2 / H) * HIVE_BOX;
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 32, 32, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, hiveTable(half));
      count = Math.round(Math.min(90, 20 + half * 0.16));
      sparks = new HiveSparks(half, count);
      for (let i = 0; i < 150; i++) sparks.step(1 / 60);
    }
    size();
  }
  function draw() {
    if (gl.isContextLost() || !tiles || !dots || !sparks) return;
    const u = cv.height / HIVE_BOX;
    gl.viewport(0, 0, cv.width, cv.height);
    for (const g of [tiles, dots]) {
      gl.useProgram(g.p);
      gl.uniform2f(g.u.uRes ?? null, cv.width, cv.height);
      gl.uniform2f(g.u.uC ?? null, cv.width / 2, -HIVE_TOP * u);
      gl.uniform1f(g.u.uU ?? null, u);
      gl.uniform1f(g.u.uT ?? null, T % 3600);
      gl.uniform1f(g.u.uTop ?? null, HIVE_TOP);
      gl.uniform1f(g.u.uBot ?? null, HIVE_BOTTOM);
      gl.uniform1i(g.u.uTex ?? null, 0);
      gl.uniform1i(g.u.uLut ?? null, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, g === tiles ? quad : points);
      gl.enableVertexAttribArray(g.a);
      if (g === tiles) {
        gl.disable(gl.BLEND);
        gl.vertexAttribPointer(g.a, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else {
        gl.bufferData(gl.ARRAY_BUFFER, sparks.fill(), gl.DYNAMIC_DRAW);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.vertexAttribPointer(g.a, 4, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.POINTS, 0, count * HIVE_TAIL);
      }
    }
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
      sparks?.step(dt);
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
    const run = !mq.matches && onScreen && !document.hidden && !gl.isContextLost();
    if (run && !raf) {
      last = 0;
      acc = 0;
      gaps.length = 0;
      gov = fireGovQuiet(gov, now());
      raf = requestAnimationFrame(frame);
    } else if (!run) {
      stop();
      if (mq.matches) draw();
    }
  }
  const lost = (e: Event) => {
    e.preventDefault();
    stop();
    cv.removeAttribute("data-on");
  };
  const back = () => {
    if (!build()) return;
    measure();
    cv.setAttribute("data-on", "");
    sync();
  };
  if (!build()) return null;
  measure();
  draw();
  cv.setAttribute("data-on", "");
  const io = new IntersectionObserver((es) => {
    onScreen = es[es.length - 1].isIntersecting;
    sync();
  });
  io.observe(cv);
  const ro = new ResizeObserver(() => {
    measure();
    draw();
    gov = fireGovQuiet(gov, now());
  });
  ro.observe(cv);
  cv.addEventListener("webglcontextlost", lost);
  cv.addEventListener("webglcontextrestored", back);
  document.addEventListener("visibilitychange", sync);
  mq.addEventListener("change", sync);
  sync();
  return () => {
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
  };
}

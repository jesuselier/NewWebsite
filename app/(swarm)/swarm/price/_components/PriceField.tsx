"use client";

import { useEffect, useRef, type RefObject } from "react";
import { fireDrawEvery, fireDrawLevel, fireGovFrame, fireGovQuiet, fireGovStart, fireHalf, fireStartLevel, frameInterval, pingCost } from "@/lib/hub/charts/fireGovernor";
import { HIVE_IMAGE } from "@/lib/hub/charts/hiveShader";
import {
  bigLanes, bigShown, HEAD_FS, HEAD_VS, headData, MARK_ATTRS, MARK_FS, MARK_STRIDE, MARK_UNIFORMS, MARK_VS, markData, restLanes, SIGN_FS, SIGN_UNIFORMS, SIGN_VS,
  TAO_STILL_T, taoPlace, taoScale, TRAIL_ATTRS, TRAIL_FS, TRAIL_STRIDE, TRAIL_UNIFORMS, TRAIL_VS, trailData, type Lane, type Orbit,
} from "@/lib/hub/charts/taoArt";

// The price page's art under the headline (Dec 28, 2026): TAO's sign and the subnets in orbit round it (taoArt.ts),
// aria-hidden. As the gamma page's (GammaField.tsx): it starts after the first paint, when the browser is idle; until
// then, without JavaScript or WebGL and after a lost context, the glow in price.css (.gh-glow) stands alone. The burns
// page's governor sets its quality from the real frame rate; it stops off screen and in a hidden tab, and under reduced
// motion draws one still frame. The subnets come in from far out once at the start; when the price moves (`usd`), the sign
// lights up and a ring runs out over the floor. The canvas is only as tall as the room under the words, and takes no pointer.

type Spots = Record<string, WebGLUniformLocation | null>;
type Engine = { price(usd: number, up: boolean): void; end(): void };

export default function PriceField({ orbit, usd, up, words }: { orbit: Orbit; usd: number; up: boolean; words: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const now = useRef({ orbit, usd, up });
  useEffect(() => {
    now.current = { orbit, usd, up };
    engine.current?.price(usd, up);
  }, [orbit, usd, up]);
  useEffect(() => {
    let idle = 0;
    let timer = 0;
    let gone = false;
    const go = () => {
      const img = new Image();
      img.src = HIVE_IMAGE;
      // without the picture the sign and the lights still stand
      const run = (marks: HTMLImageElement | null) => {
        if (!gone && canvas.current) engine.current = start(canvas.current, () => words.current, now.current.orbit, marks, now.current.usd, now.current.up);
      };
      img.decode().then(() => run(img), () => run(null));
    };
    const first = requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(go, { timeout: 1200 });
      else timer = window.setTimeout(go, 120);
    });
    return () => {
      gone = true;
      cancelAnimationFrame(first);
      if (idle) window.cancelIdleCallback?.(idle);
      clearTimeout(timer);
      engine.current?.end();
      engine.current = null;
    };
  }, [words]);
  return <canvas ref={canvas} className="gh-art" aria-hidden="true" />;
}

function start(cv: HTMLCanvasElement, wordsOf: () => HTMLElement | null, orbit: Orbit, marks: HTMLImageElement | null, usd0: number, up0: boolean): Engine | null {
  const gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "low-power" });
  if (!gl) return null;
  const now = () => performance.now();
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  type Program = { p: WebGLProgram; u: Spots; at: number[] };
  let sign: Program | null = null;
  let trails: Program | null = null;
  let heads: Program | null = null;
  let tiles: Program | null = null;
  const buffers: Record<"quad" | "trail" | "head" | "mark", WebGLBuffer | null> = { quad: null, trail: null, head: null, mark: null };
  let W = 0;
  let H = 0;
  let place = taoPlace(1, 1);
  let big: Orbit["big"] = [];
  let lanes: Lane[] = [];
  let marksAt = new Float32Array(0);
  let trailN = 0;
  let headN = 0;
  let gov = fireGovStart(fireStartLevel(window.innerWidth), now());
  let level = fireDrawLevel(gov);
  // time since the start, the price the art knows, and when it last moved
  let T = 0;
  let tickAt = -99;
  let usd = usd0;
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
    const names = (l: readonly (readonly [string, number])[]) => l.map(([k]) => k);
    sign = link(SIGN_VS, SIGN_FS, SIGN_UNIFORMS, ["a"]);
    trails = link(TRAIL_VS, TRAIL_FS, TRAIL_UNIFORMS, names(TRAIL_ATTRS));
    heads = link(HEAD_VS, HEAD_FS, TRAIL_UNIFORMS, names(TRAIL_ATTRS));
    tiles = link(MARK_VS, MARK_FS, MARK_UNIFORMS, names(MARK_ATTRS));
    if (!sign || !trails || !heads || !tiles) return false;
    for (const k of ["quad", "trail", "head", "mark"] as const) buffers[k] = gl!.createBuffer();
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffers.quad);
    gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl!.STATIC_DRAW);
    if (marks) {
      gl!.bindTexture(gl!.TEXTURE_2D, gl!.createTexture());
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.LUMINANCE, gl!.LUMINANCE, gl!.UNSIGNED_BYTE, marks);
      gl!.generateMipmap(gl!.TEXTURE_2D);
      gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    }
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.ONE, gl!.ONE_MINUS_SRC_ALPHA);
    return true;
  }
  /** Every subnet's way round, for this width. */
  function lay() {
    const n = marks ? bigShown(place.wide, orbit.big.length) : 0;
    big = orbit.big.slice(0, n);
    lanes = bigLanes(n, place.wide);
    marksAt = new Float32Array(n * MARK_STRIDE);
    const rest = [...orbit.big.slice(n).map(([, , u]) => u), ...orbit.rest];
    const small = restLanes(rest.length, place.wide).map((lane, i) => ({ lane, up: rest[i], big: false }));
    const all = trailData([...lanes.map((lane, i) => ({ lane, up: big[i][2], big: true })), ...small]);
    const dots = headData(small);
    trailN = all.length / TRAIL_STRIDE;
    headN = dots.length / TRAIL_STRIDE;
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffers.trail);
    gl!.bufferData(gl!.ARRAY_BUFFER, all, gl!.STATIC_DRAW);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffers.head);
    gl!.bufferData(gl!.ARRAY_BUFFER, dots, gl!.STATIC_DRAW);
  }
  function size() {
    const k = taoScale(level, W, window.devicePixelRatio);
    const w = Math.max(16, Math.round(W * k));
    const h = Math.max(16, Math.round(H * k));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
  }
  function draw(still = false) {
    if (gl!.isContextLost() || !sign || !trails || !heads || !tiles) return;
    const t = still ? TAO_STILL_T : T;
    const k = cv.width / Math.max(1, W);
    const come = still ? 1 : 1 - (1 - Math.min(1, T / 2.2)) ** 3;
    const set = { uU: place.u * k, uTop: cv.height, uT: t % 3600, uUp: up, uTick: still ? 99 : T - tickAt, uIn: come, uFar: 2.2 - 1.2 * come, uPx: k };
    /** One program over one buffer. */
    const run = (pr: Program, buf: WebGLBuffer | null, sizes: readonly number[], mode: number, from: number, n: number, side: number) => {
      if (n < 1) return;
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
      for (const [name, v] of Object.entries(set)) if (name in pr.u) gl!.uniform1f(pr.u[name], v);
      gl!.uniform2f(pr.u.uC, cv.width / 2, cv.height - place.cy * k);
      if ("uRes" in pr.u) gl!.uniform2f(pr.u.uRes, cv.width, cv.height);
      if ("uSide" in pr.u) gl!.uniform1f(pr.u.uSide, side);
      if ("uTex" in pr.u) gl!.uniform1i(pr.u.uTex, 0);
      gl!.drawArrays(mode, from, n);
      pr.at.forEach((a) => a >= 0 && gl!.disableVertexAttribArray(a));
    };
    const way = TRAIL_ATTRS.map(([, n]) => n);
    const look = MARK_ATTRS.map(([, n]) => n);
    gl!.viewport(0, 0, cv.width, cv.height);
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    const behind = markData(big, lanes, t, marksAt);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, buffers.mark);
    gl!.bufferData(gl!.ARRAY_BUFFER, marksAt, gl!.DYNAMIC_DRAW);
    // what is behind the sign, the sign on its floor, then what is before it
    run(trails, buffers.trail, way, gl!.TRIANGLES, 0, trailN, -1);
    run(heads, buffers.head, way, gl!.POINTS, 0, headN, -1);
    run(tiles, buffers.mark, look, gl!.POINTS, 0, behind, -1);
    run(sign, buffers.quad, [2], gl!.TRIANGLE_STRIP, 0, 4, 0);
    run(trails, buffers.trail, way, gl!.TRIANGLES, 0, trailN, 1);
    run(heads, buffers.head, way, gl!.POINTS, 0, headN, 1);
    run(tiles, buffers.mark, look, gl!.POINTS, behind, big.length - behind, 1);
  }
  function measure() {
    const hero = cv.parentElement?.getBoundingClientRect();
    const text = wordsOf()?.getBoundingClientRect();
    // only as tall as the room under the words
    if (hero && text) cv.style.height = `${Math.max(160, Math.round(hero.bottom - text.bottom))}px`;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (w === W && h === H) return;
    W = w;
    H = h;
    place = taoPlace(W, H);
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
      if (v === usd) return;
      usd = v;
      // the subnets are still coming in: no ring over that
      if (T > 3 && raf) tickAt = T;
      if (!raf) {
        up = upTo;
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

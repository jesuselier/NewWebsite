"use client";

import { useEffect, useRef } from "react";
import { CELL_FS, CELL_VS, honeycomb, pairCells, SPARK_FS, SPARK_VS, sparks } from "@/lib/newYearShader";

const STARS = 90;
const BURSTS = 5;
const EACH = 150;
/** the sparks and their tails: seconds behind, brightness */
const TAIL = [[0.12, 0.22], [0.06, 0.45], [0, 1]] as const;
/** seconds: the old year comes in, holds, then its last digit bursts and lands as the new one's */
const ARRIVE = 1.1;
const TURN = 2.1;
const TURN_FOR = 1.9;

function program(g: WebGLRenderingContext, vs: string, fs: string) {
  const p = g.createProgram();
  for (const [type, src] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]] as const) {
    const s = g.createShader(type);
    if (!s) throw new Error("no shader");
    g.shaderSource(s, src);
    g.compileShader(s);
    g.attachShader(p, s);
  }
  g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || "link");
  return p;
}

/**
 * The hero's moving picture (lib/newYearShader.ts), over the words "2027" that stand in the HTML for everybody else:
 * without JavaScript or WebGL those words stay, drawn in gold by the stylesheet. It stops off screen and in a hidden tab,
 * and is one still frame for a reader who asked for less motion. A tap on the year plays the change again.
 */
export default function NewYearArt() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const hero = canvas?.parentElement;
    const year = hero?.querySelector<HTMLElement>("[data-year]");
    const g = canvas?.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!canvas || !hero || !year || !g) return;
    let cellP: WebGLProgram, sparkP: WebGLProgram;
    try {
      cellP = program(g, CELL_VS, CELL_FS);
      sparkP = program(g, SPARK_VS, SPARK_FS);
    } catch {
      return;
    }
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const cellB = g.createBuffer(), sparkB = g.createBuffer();
    g.bindBuffer(g.ARRAY_BUFFER, sparkB);
    g.bufferData(g.ARRAY_BUFFER, sparks(STARS, BURSTS, EACH), g.STATIC_DRAW);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);

    let w = 0, h = 0, dpr = 1, count = 0, cell = 8, frame = 0, seen = true, dead = false;
    let box: [number, number, number, number] = [0, 0, 1, 1];
    let clock = 0, last = 0;

    const cellsOf = (text: string, font: string, bw: number, bh: number) => {
      const c = document.createElement("canvas");
      c.width = bw;
      c.height = bh;
      const x = c.getContext("2d", { willReadFrequently: true });
      if (!x) return [];
      x.font = font;
      x.textBaseline = "alphabetic";
      // each digit where the new year's stands, so the three they share do not move
      const m = x.measureText("2027");
      const top = (bh + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, left = (bw - m.width) / 2;
      x.fillText(text.slice(0, 3), left, top);
      x.fillText(text.slice(3), left + x.measureText("202").width, top);
      const d = x.getImageData(0, 0, bw, bh).data;
      return honeycomb((px, py) => (px < 0 || py < 0 || px >= bw || py >= bh ? 0 : d[((py | 0) * bw + (px | 0)) * 4 + 3] / 255), bw, bh, cell);
    };

    const layout = () => {
      const r = hero.getBoundingClientRect(), y = year.getBoundingClientRect(), cs = getComputedStyle(year);
      if (!r.width || !y.width) return;
      w = r.width;
      h = r.height;
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      box = [y.left - r.left, y.top - r.top, y.width, y.height];
      cell = Math.max(5.5, parseFloat(cs.fontSize) / 25);
      const font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, bw = Math.ceil(y.width), bh = Math.ceil(y.height);
      const at = (p: [number, number]): [number, number] => [p[0] + box[0], p[1] + box[1]];
      const data = pairCells(cellsOf("2026", font, bw, bh).map(at), cellsOf("2027", font, bw, bh).map(at));
      count = data.length / 8;
      g.bindBuffer(g.ARRAY_BUFFER, cellB);
      g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW);
    };

    const attr = (p: WebGLProgram, list: [string, number][]) => {
      const stride = list.reduce((n, [, size]) => n + size * 4, 0);
      let at = 0;
      for (const [name, size] of list) {
        const i = g.getAttribLocation(p, name);
        if (i >= 0) {
          g.enableVertexAttribArray(i);
          g.vertexAttribPointer(i, size, g.FLOAT, false, stride, at);
        }
        at += size * 4;
      }
    };
    const set = (p: WebGLProgram, u: Record<string, number | number[]>) => {
      for (const [name, v] of Object.entries(u)) {
        const l = g.getUniformLocation(p, name);
        if (typeof v === "number") g.uniform1f(l, v);
        else if (v.length === 2) g.uniform2fv(l, v);
        else g.uniform4fv(l, v);
      }
    };

    const draw = (t: number) => {
      if (!count) return;
      g.viewport(0, 0, canvas.width, canvas.height);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      const base = { uRes: [w, h], uDpr: dpr, uT: t };
      g.useProgram(sparkP);
      g.bindBuffer(g.ARRAY_BUFFER, sparkB);
      attr(sparkP, [["s", 4], ["k", 1]]);
      set(sparkP, { ...base, uSky: Math.min(0.42, (box[1] + box[3]) / h), uGo: TURN + 0.4 });
      for (const [lag, dim] of TAIL) {
        set(sparkP, { uLag: lag, uDim: dim });
        g.drawArrays(g.POINTS, 0, STARS + BURSTS * EACH);
      }
      g.useProgram(cellP);
      g.bindBuffer(g.ARRAY_BUFFER, cellB);
      attr(cellP, [["a", 2], ["b", 2], ["r", 4]]);
      set(cellP, { ...base, uCell: cell * 1.16, uBox: box, uIn: Math.min(1, t / ARRIVE), uM: Math.max(0, Math.min(1, (t - TURN) / TURN_FOR)) });
      for (const soft of [1, 0]) {
        set(cellP, { uSoft: soft });
        g.drawArrays(g.POINTS, 0, count);
      }
      hero.dataset.art = "on";
    };

    const tick = (now: number) => {
      frame = 0;
      if (dead || !seen || document.hidden) return;
      // a pause (a hidden tab, the hero off screen) does not count
      clock += Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      draw(clock);
      frame = requestAnimationFrame(tick);
    };
    const run = () => {
      if (dead) return;
      if (still.matches) draw(9.35);
      else if (!frame) {
        last = 0;
        frame = requestAnimationFrame(tick);
      }
    };
    const again = () => {
      if (clock > TURN + TURN_FOR) clock = ARRIVE;
    };

    const size = new ResizeObserver(() => {
      layout();
      if (still.matches) draw(9.35);
    });
    const eye = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      if (seen) run();
    });
    const lost = () => {
      dead = true;
      delete hero.dataset.art;
    };
    canvas.addEventListener("webglcontextlost", lost);
    document.addEventListener("visibilitychange", run);
    year.addEventListener("click", again);
    // the year is cut from its own typeface, so the cells wait for it
    const start = () => {
      if (dead) return;
      size.observe(hero);
      eye.observe(hero);
    };
    const cs = getComputedStyle(year);
    document.fonts.load(`${cs.fontWeight} 100px ${cs.fontFamily}`, "2027").then(start, start);
    return () => {
      dead = true;
      cancelAnimationFrame(frame);
      size.disconnect();
      eye.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      document.removeEventListener("visibilitychange", run);
      year.removeEventListener("click", again);
    };
  }, []);
  return <canvas ref={ref} className="ny-art" aria-hidden="true" />;
}

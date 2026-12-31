"use client";

import { useEffect, useRef, useState } from "react";

// The chart puts itself together out of blocks (Jesus, Dec 31, 2026: "in the two seconds it takes or whatever to load the
// portfolio or a whale wallet you can have it assemble block by block in a cool animation so it doesn't look plain / If
// that doesn't bloat any more time"). While the wallet is read they fall and pile up, all as high: it says how far the
// reading is and nothing about the wallet. The moment the line is known it is there at once, and behind it the same
// blocks run into its shape and melt into it. Nothing waits for this: it only draws, a millisecond a frame, and is gone.

const GAP = 3;
/** Milliseconds: how long one falls, how long it glows after, how long the line's sweep takes from left to right, and the melting. */
const [FALL, GLOW, SWEEP, MELT] = [340, 420, 320, 300];
/** How high the pile gets while something is missing; and the rows a second that sink away under it when that takes long, so that it never stands still. */
const [HIGH, SINK] = [0.72, 1.1];

type Block = { col: number; /** Its place from the bottom, and where it came from. */ row: number; from: number; at: number; /** Too many for the line: it goes. */ gone?: boolean; tone: number };
type Pile = { cols: number; rows: number; size: number; w: number; h: number; blocks: Block[]; tops: number[]; began: number; seen: number; sunk: number; shape: number[] | null; turned: number };
/** The one pile there is: the chart that takes the place of the reading goes on with it. */
let pile: Pile | null = null;

const near = (a: number, b: number): boolean => Math.abs(a - b) < 4;
/** `shaping`: the chart asks. Without a pile there was no wait (a wallet kept from before), and nothing plays. */
function pileFor(w: number, h: number, now: number, shaping: boolean): Pile | null {
  if (pile && !pile.shape && now - pile.seen < 600 && near(pile.w, w) && (shaping || near(pile.h, h))) return Object.assign(pile, { h, seen: now });
  if (shaping) return null;
  const size = Math.max(11, Math.min(20, Math.round(w / (w < 520 ? 28 : 44))));
  const cols = Math.max(1, Math.floor((w + GAP) / size));
  return (pile = { cols, rows: Math.ceil(h / size), size: (w + GAP) / cols, w, h, blocks: [], tops: Array.from({ length: cols }, () => 0), began: now, seen: now, sunk: 0, shape: null, turned: 0 });
}

/** One more on the lowest of a few places: about as high everywhere, never as straight as a wall. */
function drop(p: Pile, at: number): void {
  let col = Math.floor(Math.random() * p.cols);
  for (let i = 0; i < 3; i++) {
    const other = Math.floor(Math.random() * p.cols);
    if (p.tops[other] < p.tops[col]) col = other;
  }
  p.blocks.push({ col, row: p.tops[col]++, from: p.rows + p.sunk + 1, at: at + Math.random() * 90, tone: Math.random() });
}

/** The line is known: which blocks stay, which go, and which are still to fall. `line`: how high it is, 0 to 1, that far along. */
function turn(p: Pile, line: (x: number) => number, now: number): void {
  p.shape = Array.from({ length: p.cols }, (_, c) => Math.max(0.35, (line((c + 0.5) / p.cols) * p.h) / p.size));
  p.turned = now;
  const mine = p.shape.map(() => [] as Block[]);
  for (const b of p.blocks) mine[b.col].push(b);
  mine.forEach((bs, c) => {
    const least = Math.ceil(p.shape![c]);
    const start = now + (c / p.cols) * SWEEP;
    bs.sort((a, b) => a.row - b.row).forEach((b, i) => {
      // where it is right now, falling or lying
      const t = Math.min(1, Math.max(0, (now - b.at) / FALL));
      Object.assign(b, { from: b.from + (b.row - b.from) * t * t - p.sunk, row: i, at: start - FALL * 0.4, gone: i >= least });
    });
    for (let i = bs.length; i < least; i++) p.blocks.push({ col: c, row: i, from: p.rows + 1 + i * 0.6, at: start + (i - bs.length) * 9, tone: Math.random() });
  });
  p.sunk = 0;
}

type Look = { still: string; way: string };
/** One frame; false: there is nothing left to draw. */
function draw(g: CanvasRenderingContext2D, p: Pile, look: Look, part: number, now: number): boolean {
  const past = Math.min(100, now - p.seen);
  p.seen = now;
  if (!p.shape) {
    const t = (now - p.began) / 1000;
    p.sunk += (Math.max(0, Math.min(1, (t - 1.6) / 1.5)) * SINK * past) / 1000;
    const most = p.cols * p.rows;
    const want = most * HIGH * Math.max(part, 1 - Math.exp(-t / 1.5)) + p.sunk * p.cols;
    // many at once (the page was busy) still come one after the other
    const less = want - p.tops.reduce((s, x) => s + x, 0);
    for (let i = 0; i < less; i++) drop(p, now + (i / less) * Math.min(320, less * 4));
    if (p.sunk > 1) p.blocks = p.blocks.filter((b) => b.row - p.sunk > -1);
  }
  const over = p.shape ? now - p.turned - SWEEP - FALL - 160 : 0;
  const melt = Math.max(0, Math.min(1, over / MELT));
  g.clearRect(0, 0, p.w, p.h);
  if (melt >= 1) return false;
  const side = p.size - GAP * (1 - melt);
  const lying = [0, 1, 2].map(() => new Path2D());
  const turned = new Path2D();
  const put = (path: Path2D, b: Block, row: number, tall = 1) => path.roundRect(b.col * p.size, p.h - (row + tall) * p.size + (p.size - side), side, Math.max(1, side - (1 - tall) * p.size), 3 * (1 - melt));
  const bright: [Path2D, number][] = [];
  for (const b of p.blocks) {
    const t = (now - b.at) / FALL;
    if (t < 0 && !p.shape) continue;
    const s = Math.min(1, Math.max(0, t));
    const row = b.from + (b.row - b.from) * (p.shape ? 1 - (1 - s) ** 3 : s * s) - p.sunk;
    const glow = t < 1 ? 0.5 : Math.max(0, 1 - (now - b.at - FALL) / GLOW);
    if (b.gone) {
      if (s >= 1) continue;
      const path = new Path2D();
      put(path, b, row);
      bright.push([path, (1 - s) * 0.3]);
      continue;
    }
    // the topmost ends where the line runs
    const tall = p.shape ? Math.min(1, p.shape[b.col] - b.row) : 1;
    put(p.shape && s >= 0.6 ? turned : lying[Math.floor(b.tone * 3)], b, row, Math.max(0.12, tall));
    if (glow > 0.02) {
      const path = new Path2D();
      put(path, b, row, Math.max(0.12, tall));
      bright.push([path, glow * (p.shape ? 0.4 : 0.6)]);
    }
  }
  g.fillStyle = look.still;
  lying.forEach((path, i) => {
    g.globalAlpha = 0.55 + i * 0.2;
    g.fill(path);
  });
  g.fillStyle = look.way;
  g.globalAlpha = 0.42 * (1 - melt);
  g.fill(turned);
  g.fillStyle = "#F5F5F7";
  for (const [path, a] of bright) {
    g.globalAlpha = a * (1 - melt);
    g.fill(path);
  }
  g.globalAlpha = 1;
  return true;
}

/** `part`: how much of the wallet is read, 0 to 1. `line`: how high the line is, 0 to 1, that far along; with it the blocks run into it, once. */
export default function Blocks({ part = 0, line, up = true }: { part?: number; line?: (x: number) => number; up?: boolean }) {
  const at = useRef<HTMLCanvasElement>(null);
  const now = useRef({ part, line, up });
  const [over, setOver] = useState(false);
  useEffect(() => {
    now.current = { part, line, up };
  }, [part, line, up]);
  useEffect(() => {
    const canvas = at.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g || !("roundRect" in Path2D.prototype) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const css = getComputedStyle(canvas);
    const look = { still: css.getPropertyValue("--fill") || "#3A3A3C", way: css.getPropertyValue(now.current.up ? "--up" : "--dn") || "#30D158" };
    let frame = 0;
    let p: Pile | null = null;
    const step = () => {
      if (p && draw(g, p, look, now.current.part, performance.now())) frame = requestAnimationFrame(step);
      else setOver(true);
    };
    // it starts once it has a size: behind another tab of the page nobody sees it
    const sized = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = canvas;
      cancelAnimationFrame(frame);
      if (!w || !h) return;
      if (!p || !near(p.w, w) || !near(p.h, h)) {
        const { line } = now.current;
        const t = performance.now();
        p = p && line ? null : pileFor(w, h, t, !!line);
        const sharp = Math.min(2, devicePixelRatio || 1);
        canvas.width = Math.round(w * sharp);
        canvas.height = Math.round(h * sharp);
        g.scale(sharp, sharp);
        if (p && line) turn(p, line, t);
      }
      step();
    });
    sized.observe(canvas);
    return () => {
      sized.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return over ? null : <canvas ref={at} className="pf-blocks" aria-hidden="true" />;
}

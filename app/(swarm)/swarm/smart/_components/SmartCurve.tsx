"use client";

import { useEffect, useRef } from "react";
import { coinMark } from "@/lib/hub/charts/bubbles";
import { SMART_COINS, SMART_IQ, type SmartCoin } from "@/lib/hub/smart";
import { CURVE_STOPS, apart, bell, cell, curveRgb, hive, iqX, type Cell } from "./curve";

// The quiz's art (Dec 22, 2026): the IQ curve, a hive of light under one bright line, the smart end lit. Before a game the
// eight coins glide along it (they pass every place, so none is given one); a player's coin then stands at 100, and in a
// game both coins move along it with every answer. The curve, its colors and the scale are in the server's HTML; the
// canvas adds the cells, the sparks and the coins. It is aria-hidden: the panel says every score in words. It stops off
// screen and in a hidden tab, and draws one still frame under reduced motion. The canvas takes no pointer.

export type CurvePlayer = { coin: SmartCoin; iq: number };
type Props = { you: CurvePlayer | null; them: CurvePlayer | null; waiting?: boolean; on?: boolean; won?: boolean };
type Engine = { set(p: Props): void; end(): void };

const css = (x: number, a = 1) => `rgba(${curveRgb(x).join(",")},${a})`;
const D = Array.from({ length: 101 }, (_, i) => `${i ? "L" : "M"}${i * 10} ${(100 - 100 * bell(i / 100)).toFixed(2)}`).join("");

export default function SmartCurve(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
    engine.current?.set(props);
  });
  useEffect(() => {
    if (!canvas.current) return;
    engine.current = start(canvas.current);
    engine.current?.set(latest.current);
    return () => {
      engine.current?.end();
      engine.current = null;
    };
  }, []);
  return (
    <div className="sm-curve" aria-hidden="true" data-on={props.on || undefined}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
        <defs>
          <linearGradient id="sm-c" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor={css(0, 0)} />
            {CURVE_STOPS.map(([at]) => (
              <stop key={at} offset={at ? (at < 1 ? at : 0.93) : 0.07} stopColor={css(at)} />
            ))}
            <stop offset="1" stopColor={css(1, 0)} />
          </linearGradient>
          <linearGradient id="sm-d" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".34" />
            <stop offset="1" stopColor="#fff" stopOpacity=".03" />
          </linearGradient>
          <mask id="sm-m">
            <path d={`${D}V100H0Z`} fill="url(#sm-d)" />
          </mask>
        </defs>
        <rect width="1000" height="100" fill="url(#sm-c)" mask="url(#sm-m)" />
        <path d={D} fill="none" stroke="url(#sm-c)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      <canvas ref={canvas} />
      <p className="sm-iqs">
        {SMART_IQ.map((n) => (
          <span key={n} style={{ left: `${(iqX(n) * 100).toFixed(2)}%` }}>
            IQ {n}
          </span>
        ))}
      </p>
    </div>
  );
}

type Actor = { key: string; art: HTMLCanvasElement | null; x: number; to: number; drop: number; vel: number; a: number; aTo: number; iq: number | null; shown: number };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; burst: boolean };

function start(cv: HTMLCanvasElement): Engine | null {
  const g = cv.getContext("2d");
  if (!g) return null;
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  let W = 0;
  let H = 0;
  let top = 0;
  let r = 6;
  let R = 17;
  let dpr = 1;
  let cells: Cell[] = [];
  let base: HTMLCanvasElement | null = null;
  const lit = new Map<number, number>();
  const sparks: Spark[] = [];
  const actors = new Map<string, Actor>();
  let props: Props = { you: null, them: null };
  let t = 0;
  let next = 0;
  let raf = 0;
  let last = 0;
  let onScreen = true;
  let cheered = false;

  const yAt = (x: number) => top + (H - top) * (1 - bell(x));

  function size() {
    const box = cv.getBoundingClientRect();
    if (!box.width) return;
    W = box.width;
    H = box.height;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    r = W < 700 ? 4.6 : 6.6;
    R = W < 700 ? 17 : 23;
    // the line's own box is the svg's: under the room kept for a coin and its number
    top = cv.parentElement!.querySelector("svg")!.getBoundingClientRect().top - box.top;
    cells = hive(W, H - top, r);
    lit.clear();
    base = document.createElement("canvas");
    base.width = cv.width;
    base.height = cv.height;
    const b = base.getContext("2d")!;
    b.scale(dpr, dpr);
    for (const c of cells) {
      cell(b, c.x, c.y + top, r * 0.86);
      b.fillStyle = css(c.x / W, Math.min(1, c.light));
      b.fill();
    }
  }

  /** A coin's round picture, drawn once: its logo on the light plate, or its first letter. */
  function plate(coin: SmartCoin | null): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const p = c.getContext("2d")!;
    const mark = coin ? coinMark(`cg:${coin.id}`, coin.sym) : { src: null, letter: "?" };
    const ground = (fill: string) => {
      p.fillStyle = fill;
      p.beginPath();
      p.arc(48, 48, 48, 0, 2 * Math.PI);
      p.fill();
    };
    ground(mark.src ? "#EEEBE4" : "#2A2A2F");
    if (mark.src) {
      const img = new Image();
      img.onload = () => {
        p.save();
        p.beginPath();
        p.arc(48, 48, 48, 0, 2 * Math.PI);
        p.clip();
        p.drawImage(img, 0, 0, 96, 96);
        p.restore();
        if (mq.matches) draw();
      };
      img.src = mark.src;
    } else {
      p.fillStyle = "#EEEBE4";
      p.font = '700 46px "Hanken Grotesk", sans-serif';
      p.textAlign = "center";
      p.textBaseline = "middle";
      p.fillText(mark.letter, 48, 51);
    }
    return c;
  }

  function cast() {
    const { you, them, waiting, won } = props;
    const want = new Map<string, { coin: SmartCoin | null; to: number; iq: number | null }>();
    if (you) {
      const both = !!them || !!waiting;
      const [a, b] = both ? apart(iqX(you.iq), iqX(them?.iq ?? you.iq), (2 * R + 8) / W) : [iqX(you.iq), 0];
      want.set("you", { coin: you.coin, to: a, iq: you.iq });
      if (them) want.set("them", { coin: them.coin, to: b, iq: them.iq });
      else if (waiting) want.set("wait", { coin: null, to: b, iq: null });
    }
    for (const [key, w] of want) {
      const id = `${key}:${w.coin?.id ?? "?"}:${w.coin?.sym ?? ""}`;
      const had = actors.get(key);
      if (had && had.key === id) {
        had.to = w.to;
        had.iq = w.iq;
        had.aTo = 1;
        continue;
      }
      // a coin that was gliding by goes on from where it is; any other one drops onto its place
      const glide = w.coin && key === "you" ? actors.get(`g:${w.coin.id}`) : undefined;
      const from = glide && glide.a > 0.3 && glide.x > 0.02 && glide.x < 0.98 ? glide : null;
      if (from) actors.delete(`g:${w.coin!.id}`);
      actors.set(key, { key: id, art: plate(w.coin), x: from?.x ?? w.to, to: w.to, drop: from ? 0 : -46, vel: 0, a: from?.a ?? 0, aTo: 1, iq: w.iq, shown: w.iq ?? 0 });
    }
    for (const [key, a] of actors) if (key.startsWith("g:") ? !!you : !want.has(key)) a.aTo = 0;
    if (!you && !mq.matches)
      for (const [i, c] of SMART_COINS.entries()) {
        const had = actors.get(`g:${c.id}`);
        if (had) had.aTo = 1;
        else actors.set(`g:${c.id}`, { key: c.id, art: plate(c), x: ((i + 0.5) / SMART_COINS.length) * 1.12 - 0.06, to: 0, drop: 0, vel: 0, a: 0, aTo: 1, iq: null, shown: 0 });
      }
    if (won && !cheered && !mq.matches) {
      const x = want.get("you")?.to ?? 0.5;
      for (let i = 0; i < 34; i++) sparks.push({ x: x * W, y: yAt(x) - R, vx: (Math.random() - 0.5) * 260, vy: -60 - Math.random() * 190, life: 1.5, burst: true });
    }
    cheered = !!won;
  }

  /** The cell under a landing spark lights, and its neighbours a little. */
  function light(x: number, y: number, k: number) {
    for (const [i, c] of cells.entries()) {
      const d = Math.hypot(c.x - x, c.y + top - y);
      if (d < r * 3.2) lit.set(i, Math.max(lit.get(i) ?? 0, k * (1 - d / (r * 3.6))));
    }
  }

  function step(dt: number) {
    t += dt;
    if (t > next) {
      // a spark falls where a normal curve says it should, a little toward the smart end
      next = t + 0.09 + Math.random() * 0.12;
      const z = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
      const x = iqX(Math.min(147, Math.max(53, 104 + 17 * z)));
      if (sparks.length < 60) sparks.push({ x: x * W, y: -4, vx: 0, vy: 40 + Math.random() * 40, life: 9, burst: false });
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.vy += 190 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      const hit = s.y >= yAt(s.x / W) && s.vy > 0;
      if (hit) light(s.x, s.y + r, 0.95);
      if (hit || s.life < 0) sparks.splice(i, 1);
    }
    for (const [i, v] of lit) {
      const n = v - dt * 0.75;
      if (n > 0) lit.set(i, n);
      else lit.delete(i);
    }
    for (const [key, a] of actors) {
      a.a += (a.aTo - a.a) * Math.min(1, dt * 7);
      if (a.aTo === 0 && a.a < 0.02) {
        actors.delete(key);
        continue;
      }
      if (key.startsWith("g:")) {
        // slower over the top, as anything climbing a hill
        a.x += dt * (0.026 + 0.014 * (1 - bell(a.x)));
        if (a.x > 1.06) a.x -= 1.12;
        continue;
      }
      const go = (a.to - a.x) * Math.min(1, dt * 3.6);
      a.x += go;
      if (Math.abs(go) > 0.0006) light(a.x * W, yAt(a.x) + r, 0.8);
      a.vel += (-a.drop * 190 - a.vel * 15) * dt;
      a.drop += a.vel * dt;
      if (a.iq !== null) a.shown += (a.iq - a.shown) * Math.min(1, dt * 5);
    }
  }

  function draw() {
    if (!base || !W) return;
    g!.setTransform(1, 0, 0, 1, 0, 0);
    g!.clearRect(0, 0, cv.width, cv.height);
    g!.drawImage(base, 0, 0);
    g!.scale(dpr, dpr);
    for (const [i, v] of lit) {
      const c = cells[i];
      cell(g!, c.x, c.y + top, r * 0.86);
      g!.fillStyle = css(c.x / W, v * 0.9);
      g!.fill();
    }
    for (const s of sparks) {
      g!.fillStyle = css(s.x / W, s.burst ? Math.min(1, s.life) : 0.85);
      cell(g!, s.x, s.y, s.burst ? 3 : 2.3);
      g!.fill();
    }
    for (const [key, a] of actors) {
      if (!a.art || a.a < 0.02) continue;
      const glide = key.startsWith("g:");
      const size = glide ? R * 0.88 : R;
      const x = a.x * W;
      const y = yAt(a.x) - size - 4 + a.drop + (key === "wait" ? 3 * Math.sin(t * 3) : 0);
      g!.globalAlpha = a.a * (key === "wait" ? 0.65 + 0.35 * Math.sin(t * 3) : 1);
      g!.fillStyle = key === "you" ? "#EEEBE4" : "#0B0B0D";
      g!.beginPath();
      g!.arc(x, y, size + 2.5, 0, 2 * Math.PI);
      g!.fill();
      g!.drawImage(a.art, x - size, y - size, size * 2, size * 2);
      if (a.iq !== null) {
        g!.fillStyle = "#EEEBE4";
        g!.font = `700 ${W < 700 ? 17 : 22}px "Hanken Grotesk", "Hanken Fallback", sans-serif`;
        g!.textAlign = "center";
        g!.fillText(String(Math.round(mq.matches ? a.iq : a.shown)), x, y - size - 9);
      }
    }
    g!.globalAlpha = 1;
  }

  /** Reduced motion: everything where it belongs, once. */
  function still() {
    for (const [key, a] of actors) {
      if (a.aTo === 0) actors.delete(key);
      a.a = 1;
      a.drop = 0;
      a.x = a.to;
    }
    draw();
  }
  function frame(ts: number) {
    raf = requestAnimationFrame(frame);
    // 60 a second is plenty on a 120 Hz screen
    if (last && ts - last < 12) return;
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    step(dt);
    draw();
  }
  function run() {
    const go = onScreen && !document.hidden && !mq.matches;
    if (go && !raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
    } else if (!go && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (mq.matches) still();
  }
  const again = () => {
    size();
    cast();
    run();
    if (!raf) draw();
  };
  const ro = new ResizeObserver(again);
  ro.observe(cv);
  const io = new IntersectionObserver((e) => {
    onScreen = e[e.length - 1].isIntersecting;
    run();
  });
  io.observe(cv);
  document.addEventListener("visibilitychange", run);
  mq.addEventListener("change", again);
  size();
  return {
    set(p) {
      props = p;
      if (!W) return;
      cast();
      run();
    },
    end() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", run);
      mq.removeEventListener("change", again);
    },
  };
}

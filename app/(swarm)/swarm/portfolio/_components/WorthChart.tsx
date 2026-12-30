"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { utcClock, utcDay } from "@/lib/hub/format";
import { heaps, spaced } from "@/lib/hub/chartTools";
import TradeMark, { MARK_PX, TradeKey } from "../../subnets/_components/TradeMark";
import MarkCard, { markWords } from "./MarkCard";
import type { Bagful, Trade } from "./useBags";

const H = 300;
const PAD = 16;
/** Marks nearer to each other than this, of a hundred, are one. */
const LEAST = 3;
/** How near to a mark a finger or the mouse has to be for its card, in pixels. */
const near = (e: PointerEvent): number => (e.pointerType === "mouse" ? 14 : 22);
const idOf = (d: Trade): string => `${d.b} ${d.n} ${d.buy}`;

/** What it was all worth over the range, with every purchase (a green B) and sale (a red S) on it. Slide over it and the page's number becomes that moment's; at a mark a card says which coin, at what price, and what it is up or down. */
export default function WorthChart({ b, up, at, onAt, words }: { b: Pick<Bagful, "grid" | "w" | "trades" | "unit" | "signed" | "money">; up: boolean; at: number | null; onAt: (i: number | null) => void; words: string }) {
  const { grid, trades } = b;
  const { worth } = b.w;
  const plot = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<string | null>(null);
  const [from, to] = [grid[0], grid[grid.length - 1]];
  const lo = Math.min(...worth);
  const hi = Math.max(...worth);
  const x = (i: number) => ((grid[i] - from) / (to - from)) * 1000;
  const y = (v: number) => (hi - lo > hi * 1e-6 ? PAD + ((hi - v) / (hi - lo)) * (H - 2 * PAD) : H / 2);
  const line = worth.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const all = trades.flatMap((d) => {
    const j = grid.findIndex((g) => g >= d.t);
    if (d.t < from || j < 1) return [];
    return [{ d, buy: d.buy, x: ((d.t - from) / (to - from)) * 100, y: (y(worth[j - 1] + ((worth[j] - worth[j - 1]) * (d.t - grid[j - 1])) / (grid[j] - grid[j - 1])) / H) * 100 }];
  });
  const marks = spaced(all, LEAST);
  const heap = heaps(all, LEAST);
  const on = tip === null ? undefined : heap.find((h) => idOf(h.at.d) === tip);
  /** The moment, and the mark within reach of it: `most` of a hundred away. */
  const point = (t: number, most: number) => {
    const p = ((t - from) / (to - from)) * 100;
    const h = heap.reduce<(typeof heap)[number] | null>((best, k) => (Math.abs(k.at.x - p) <= Math.min(most, best ? Math.abs(best.at.x - p) : most) ? k : best), null);
    setTip(h ? idOf(h.at.d) : null);
    return h?.at.d.t ?? t;
  };
  const clear = () => {
    onAt(null);
    setTip(null);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = point(from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from), (near(e) / box.width) * 100);
    onAt(grid.reduce((best, g, i) => (Math.abs(g - t) < Math.abs(grid[best] - t) ? i : best), 0));
  };
  const key = (e: KeyboardEvent) => {
    const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.key === "Escape") clear();
    if (!by) return;
    e.preventDefault();
    const i = Math.min(grid.length - 1, Math.max(0, (at ?? grid.length - 1) + by));
    onAt(i);
    point(grid[i], 50 / (grid.length - 1));
  };
  // a card a finger opened stays when the finger is gone, to be read, until the next tap somewhere else
  const open = !!on;
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => !plot.current?.contains(e.target as Node) && setTip(null);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const i = at ?? grid.length - 1;
  const [cx, cy] = on ? [on.at.x, on.at.y] : [x(i) / 10, (y(worth[i]) / H) * 100];
  const day = to - from > 2 * 86_400_000;
  const ticks = [0.02, 0.34, 0.66, 0.98].map((p) => from + p * (to - from));
  return (
    <div className="pf-chart" data-way={up ? "up" : "dn"}>
      <div ref={plot} className="pf-plot" role="slider" tabIndex={0} aria-label="Worth over time" aria-valuemin={0} aria-valuemax={grid.length - 1} aria-valuenow={i} aria-valuetext={on ? `${words}. ${markWords(on.on.map((k) => k.d), b)}` : words} onPointerDown={move} onPointerMove={move} onPointerUp={(e) => e.pointerType !== "mouse" && onAt(null)} onPointerCancel={clear} onPointerLeave={(e) => (e.pointerType === "mouse" ? clear() : onAt(null))} onBlur={clear} onKeyDown={key}>
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="pf-base" d={`M0 ${y(worth[0]).toFixed(1)}H1000`} />
          <path className="pf-area" d={`${line}L1000 ${H}L0 ${H}Z`} />
          <path className="pf-line" d={line} />
        </svg>
        {marks.map((k) => <span key={idOf(k.d)} className="td-at" data-buy={k.buy || undefined} data-on={on?.on.includes(k) || undefined} style={{ "--x": `${k.x}%`, "--y": `${k.y}%` } as CSSProperties}><TradeMark buy={k.buy} size={MARK_PX} /></span>)}
        {at === null && !on ? null : <i className="pf-cut" style={{ left: `${cx}%` }} />}
        <i className="pf-dot" style={{ left: `${cx}%`, top: `${cy}%` }} />
        {on ? <MarkCard on={on.on.map((k) => k.d)} x={cx} low={cy < 50} b={b} /> : null}
      </div>
      <p className="pf-dates" aria-hidden="true">{ticks.map((t) => <span key={t}>{day ? utcDay(t) : utcClock(t).slice(0, 5)}</span>)}</p>
      {marks.length ? <TradeKey /> : null}
    </div>
  );
}

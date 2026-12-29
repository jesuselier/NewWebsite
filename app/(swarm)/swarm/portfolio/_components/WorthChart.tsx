"use client";

import type { KeyboardEvent, PointerEvent } from "react";
import { utcClock, utcDay } from "@/lib/hub/format";
import { spaced } from "@/lib/hub/chartTools";
import TradeMark, { TradeKey } from "../../subnets/_components/TradeMark";

const H = 300;
const PAD = 16;

/** What it was all worth over the range, with every entry (up, in green) and sell (down, in red) on it. Slide over it and the page's number becomes that moment's. */
export default function WorthChart({ grid, worth, trades, up, at, onAt, words }: { grid: readonly number[]; worth: readonly number[]; trades: readonly { t: number; buy: boolean }[]; up: boolean; at: number | null; onAt: (i: number | null) => void; words: string }) {
  const [from, to] = [grid[0], grid[grid.length - 1]];
  const lo = Math.min(...worth);
  const hi = Math.max(...worth);
  const x = (i: number) => ((grid[i] - from) / (to - from)) * 1000;
  const y = (v: number) => (hi - lo > hi * 1e-6 ? PAD + ((hi - v) / (hi - lo)) * (H - 2 * PAD) : H / 2);
  const line = worth.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const marks = spaced(trades.flatMap(({ t, buy }) => {
    const j = grid.findIndex((g) => g >= t);
    if (t < from || j < 1) return [];
    return [{ buy, x: ((t - from) / (to - from)) * 100, y: (y(worth[j - 1] + ((worth[j] - worth[j - 1]) * (t - grid[j - 1])) / (grid[j] - grid[j - 1])) / H) * 100 }];
  }), 2.5);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from);
    onAt(grid.reduce((best, g, i) => (Math.abs(g - t) < Math.abs(grid[best] - t) ? i : best), 0));
  };
  const key = (e: KeyboardEvent) => {
    const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.key === "Escape") onAt(null);
    if (!by) return;
    e.preventDefault();
    onAt(Math.min(grid.length - 1, Math.max(0, (at ?? grid.length - 1) + by)));
  };
  const i = at ?? grid.length - 1;
  const day = to - from > 2 * 86_400_000;
  const ticks = [0.02, 0.34, 0.66, 0.98].map((p) => from + p * (to - from));
  return (
    <div className="pf-chart" data-way={up ? "up" : "dn"}>
      <div className="pf-plot" role="slider" tabIndex={0} aria-label="Worth over time" aria-valuemin={0} aria-valuemax={grid.length - 1} aria-valuenow={i} aria-valuetext={words} onPointerDown={move} onPointerMove={move} onPointerUp={(e) => e.pointerType !== "mouse" && onAt(null)} onPointerCancel={() => onAt(null)} onPointerLeave={() => onAt(null)} onBlur={() => onAt(null)} onKeyDown={key}>
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="pf-base" d={`M0 ${y(worth[0]).toFixed(1)}H1000`} />
          <path className="pf-area" d={`${line}L1000 ${H}L0 ${H}Z`} />
          <path className="pf-line" d={line} />
        </svg>
        {marks.map((k) => <span key={`${k.buy}${k.x}`} className="td-at" data-buy={k.buy || undefined} style={{ left: `${k.x}%`, top: `${k.y}%` }}><TradeMark buy={k.buy} /></span>)}
        {at === null ? null : <i className="pf-cut" style={{ left: `${x(i) / 10}%` }} />}
        <i className="pf-dot" style={{ left: `${x(i) / 10}%`, top: `${(y(worth[i]) / H) * 100}%` }} />
      </div>
      <p className="pf-dates" aria-hidden="true">{ticks.map((t) => <span key={t}>{day ? utcDay(t) : utcClock(t).slice(0, 5)}</span>)}</p>
      {marks.length ? <TradeKey /> : null}
    </div>
  );
}

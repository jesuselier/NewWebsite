"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { etClock, etDay } from "@/lib/hub/format";
import { spots } from "@/lib/hub/chartTools";
import { markAt, MarkStack, TradeKey, type Tip } from "../../subnets/_components/TradeMark";
import { useRoom } from "../../subnets/_components/useRoom";
import Blocks from "./Blocks";
import MarkCard, { markWords } from "./MarkCard";
import type { Bagful, Trade } from "./useBags";

const H = 300;
const PAD = 16;
const idOf = (d: Trade): string => `${d.b} ${d.n} ${d.buy}`;

/** What it made or lost over the range, with every purchase (a green B) and sale (a red S) on it. Not what it was worth: money put in is no gain, and a line that shot up with it said so (Jesus, Dec 30, 2026: "the position on teh chart seems to be off too bc if i sold then why did it go up more then"). Slide over it and the page's number becomes that moment's; on one of the circles a card says which coin, at what price, and what it is up or down. */
export default function WorthChart({ b, finding, up, at, onAt, words }: { b: Pick<Bagful, "grid" | "w" | "trades" | "unit" | "signed" | "money">; /** Its trades are still being looked for: room for their key. */ finding?: boolean; up: boolean; at: number | null; onAt: (i: number | null) => void; words: string }) {
  const { grid, trades } = b;
  const { made } = b.w;
  const plot = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);
  const [from, to] = [grid[0], grid[grid.length - 1]];
  const lo = Math.min(...made);
  const hi = Math.max(...made);
  // a range in which nothing moved is a flat line, not a mountain
  const flat = Math.max(...b.w.worth) * 1e-4;
  const x = (i: number) => ((grid[i] - from) / (to - from)) * 1000;
  const y = (v: number) => (hi - lo > flat ? PAD + ((hi - v) / (hi - lo)) * (H - 2 * PAD) : H / 2);
  const line = made.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const all = trades.flatMap((d) => {
    const j = grid.findIndex((g) => g >= d.t);
    if (d.t < from || j < 1) return [];
    return [{ d, buy: d.buy, x: ((d.t - from) / (to - from)) * 100, y: (y(made[j - 1] + ((made[j] - made[j - 1]) * (d.t - grid[j - 1])) / (grid[j] - grid[j - 1])) / H) * 100 }];
  });
  const { least, most } = useRoom(plot, true);
  // trades close to each other: a circle for each coin, the largest nearest to the line
  const marks = spots(all, least, (k) => `${k.d.n}${k.buy}`).map(({ at, on }) => {
    const coins = on.map((ks) => ({ id: idOf(ks[0].d), buy: ks[0].buy, at, trades: ks.map((k) => k.d), worth: ks.reduce((s, k) => s + (k.d.worth ?? 0), 0) })).sort((a, c) => c.worth - a.worth);
    const [sold, bought] = [false, true].map((buy) => coins.filter((c) => c.buy === buy));
    return { at, sold, bought };
  });
  const circles = marks.flatMap((m) => [...m.bought.slice(0, most), ...m.sold.slice(0, most)]);
  const side = (coins: typeof circles) => ({ ids: coins.slice(0, most).map((c) => c.id), more: Math.max(0, coins.length - most) });
  const on = tip === null ? undefined : circles.find((k) => k.id === tip.id);
  const clear = () => {
    onAt(null);
    setTip(null);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const near = markAt(e.currentTarget, e);
    const t = circles.find((k) => k.id === near?.id)?.at.d.t ?? from + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * (to - from);
    setTip(near);
    onAt(grid.reduce((best, g, i) => (Math.abs(g - t) < Math.abs(grid[best] - t) ? i : best), 0));
  };
  const key = (e: KeyboardEvent) => {
    const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.key === "Escape") clear();
    if (!by) return;
    e.preventDefault();
    const i = Math.min(grid.length - 1, Math.max(0, (at ?? grid.length - 1) + by));
    onAt(i);
    // the keys have no height: the largest trade of that moment
    const near = circles.find((k) => Math.abs(k.at.x - x(i) / 10) <= 50 / (grid.length - 1));
    setTip(near ? { id: near.id, low: near.at.y < 50 } : null);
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
  const [cx, cy] = on ? [on.at.x, on.at.y] : [x(i) / 10, (y(made[i]) / H) * 100];
  const day = to - from > 2 * 86_400_000;
  const ticks = [0.02, 0.34, 0.66, 0.98].map((p) => from + p * (to - from));
  return (
    <div className="pf-chart" data-way={up ? "up" : "dn"}>
      <div ref={plot} className="pf-plot" role="slider" tabIndex={0} aria-label="Profit and loss over time" aria-valuemin={0} aria-valuemax={grid.length - 1} aria-valuenow={i} aria-valuetext={on ? `${words}. ${markWords(on.trades, b)}` : words} onPointerDown={move} onPointerMove={move} onPointerUp={(e) => e.pointerType !== "mouse" && onAt(null)} onPointerCancel={clear} onPointerLeave={(e) => (e.pointerType === "mouse" ? clear() : onAt(null))} onBlur={clear} onKeyDown={key}>
        <Blocks up={up} line={(p) => 1 - y(made[grid.reduce((best, g, i) => (Math.abs(g - from - p * (to - from)) < Math.abs(grid[best] - from - p * (to - from)) ? i : best), 0)]) / H} />
        <svg viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <path className="pf-base" d={`M0 ${y(0).toFixed(1)}H1000`} />
          <path className="pf-area" d={`${line}L1000 ${H}L0 ${H}Z`} />
          <path className="pf-line" d={line} />
        </svg>
        {at === null && !on ? null : <i className="pf-cut" style={{ left: `${cx}%` }} />}
        <i className="pf-dot" style={{ left: `${cx}%`, top: `${cy}%` }} />
        {marks.map(({ at: k, sold, bought }) => <MarkStack key={idOf(k.d)} x={k.x} y={k.y} mid sold={side(sold)} bought={side(bought)} on={tip?.id ?? null} />)}
        {on ? <MarkCard on={on.trades} x={cx} low={tip!.low} b={b} /> : null}
      </div>
      <p className="pf-dates" aria-hidden="true">{ticks.map((t) => <span key={t}>{day ? etDay(t) : etClock(t).replace(" ET", "")}</span>)}</p>
      {marks.length || finding ? <TradeKey off={!marks.length} /> : null}
    </div>
  );
}

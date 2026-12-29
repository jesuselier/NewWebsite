"use client";

import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { bands, bookKey, ema, endsOf, farFrom, fibPrice, FIBS, INDICATORS, macd, MOST, onward, overCandles, PANES, pinTo, rsi, shift, TOOLS, type Drawn, type Geo, type IndKey, type Tool } from "@/lib/hub/chartTools";
import type { SubCandle } from "@/lib/hub/subnetCandles";
import Window from "../../_member/Window";
import { keepLines, useBook } from "./lines";

type Row = (number | null)[];
type Made = Partial<Record<"ema9" | "ema21" | "ema50" | "up" | "mid" | "lo" | "rsi" | "line" | "signal" | "bars", Row>>;
const NONE: readonly Drawn[] = [];
const at = (k: SubCandle, g: Geo) => k[0] + g.step / 2;

/** A line through the values, broken where there is none; in the drawing's own 100 by 100. */
function pathOf(row: Row | undefined, c: readonly SubCandle[], g: Geo, y: (v: number) => number): string {
  let on = false;
  let d = "";
  row?.forEach((v, i) => {
    if (v !== null && c[i]) d += `${on ? "L" : "M"}${g.x(at(c[i], g)).toFixed(2)} ${y(v).toFixed(2)}`;
    on = v !== null;
  });
  return d;
}

type Props = {
  /** 0 is TAO. */
  n: number;
  unit: "usd" | "tao";
  candles: readonly SubCandle[] | null;
  /** The closes before the first candle. */
  lead: readonly number[];
  inds: readonly IndKey[];
  onInds: (next: IndKey[]) => void;
  p: (v: number) => string;
};

/**
 * Drawing and indicators on one of the Terminal's charts (Jesus, Dec 28, 2026: "people should be able to draw indicators
 * for their charts on the swarm terminal"). Hands CandleView its two buttons, what lies over the candles and the panels
 * under them. While Draw is on the chart belongs to the finger: a tool draws, and without one a line is picked and moved.
 */
export function useChartTools({ n, unit, candles, lead, inds, onInds, p }: Props) {
  const key = bookKey(n, unit);
  const lines = useBook()[key] ?? NONE;
  const [draw, setDraw] = useState(false);
  const [menu, setMenu] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  /** What Clear took off, until the next thing drawn. */
  const [gone, setGone] = useState<readonly Drawn[] | null>(null);
  const c = useMemo(() => candles ?? [], [candles]);
  const made = useMemo((): Made => {
    const of = <T,>(f: (v: number[]) => T, cut: (m: T, k: number) => T) => overCandles(lead, c, f, cut);
    const one = (f: (v: number[]) => Row) => of(f, (m, k) => m.slice(k));
    const out: Made = {};
    if (inds.includes("ema9")) out.ema9 = one((v) => ema(v, 9));
    if (inds.includes("ema21")) out.ema21 = one((v) => ema(v, 21));
    if (inds.includes("ema50")) out.ema50 = one((v) => ema(v, 50));
    if (inds.includes("rsi")) out.rsi = one(rsi);
    if (inds.includes("boll")) Object.assign(out, of(bands, (m, k) => ({ mid: m.mid.slice(k), up: m.up.slice(k), lo: m.lo.slice(k) })));
    if (inds.includes("macd")) Object.assign(out, of(macd, (m, k) => ({ line: m.line.slice(k), signal: m.signal.slice(k), bars: m.bars.slice(k) })));
    return out;
  }, [c, lead, inds]);

  const put = (next: readonly Drawn[]) => keepLines(key, next);
  const stop = () => {
    setDraw(false);
    setTool(null);
    setSel(null);
    setGone(null);
  };
  const add = (d: Drawn) => {
    put([...lines, d]);
    setSel(Math.min(lines.length, MOST - 1));
    setTool(null);
    setGone(null);
  };
  const drop = () => {
    if (sel === null) return;
    put(lines.filter((_, i) => i !== sel));
    setSel(null);
  };
  const clear = () => {
    if (gone) {
      put(gone);
      setGone(null);
    } else {
      setGone(lines);
      put(NONE);
    }
    setSel(null);
  };

  const how = TOOLS.find((t) => t.key === tool)?.how ?? (sel !== null ? "Drag it, or its ends" : lines.length ? "Tap a line to change it" : "Pick what to draw");
  const bar = draw ? (
    <div className="ti-bar" role="toolbar" aria-label="Drawing">
      <div>
        {TOOLS.map((t) => <button key={t.key} type="button" aria-pressed={tool === t.key} aria-label={t.name} title={t.name} onClick={() => { setTool(tool === t.key ? null : t.key); setSel(null); }}>{t.label}</button>)}
      </div>
      <div>
        {sel !== null ? <button type="button" onClick={drop}>Delete</button> : lines.length || gone?.length ? <button type="button" onClick={clear}>{gone ? "Undo" : "Clear"}</button> : null}
        <button type="button" className="ti-done" onClick={stop}>Done</button>
      </div>
      <p aria-live="polite">{how}</p>
    </div>
  ) : null;

  const aside = (
    <div className="ti-do">
      <button type="button" aria-haspopup="dialog" onClick={() => setMenu(true)} title="Indicators">
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M2.5 13.5c2.5 0 3-7 5.5-7s3 7 5 7 2.5-4 4.5-4" /><path d="M2.5 17.5h15" /></svg>
        <span>Indicators</span>{inds.length ? <i>{inds.length}</i> : null}
      </button>
      <button type="button" aria-pressed={draw} onClick={() => (draw ? stop() : setDraw(true))} title="Draw">
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 17l1-4L13.5 3.5l3 3L7 16z" /><path d="M11.5 5.5l3 3" /></svg>
        <span>Draw</span>
      </button>
      <Window open={menu} label="Indicators" at="indicators" onClose={() => setMenu(false)}>
        <header className="mw-top"><h2>Indicators</h2></header>
        {INDICATORS.map((x) => (
          <label key={x.key} className="tm-check"><input type="checkbox" checked={inds.includes(x.key)} onChange={(e) => onInds(e.target.checked ? [...inds, x.key] : inds.filter((k) => k !== x.key))} /><span><b>{x.name}</b><i>{x.line}</i></span></label>
        ))}
      </Window>
    </div>
  );

  /** `on`: the candle being read out, by its place in the list; the newest when none is. */
  const val = (row: Row | undefined, on: number | null) => row?.[on ?? row.length - 1] ?? null;
  const keys = (on: number | null): ReactNode => {
    const rows = ([["ema9", "EMA 9"], ["ema21", "EMA 21"], ["ema50", "EMA 50"]] as const).flatMap(([k, name]) => (made[k] ? [{ k, name, v: val(made[k], on) }] : []));
    if (!rows.length && !made.mid) return null;
    return (
      <ul className="ti-key">
        {rows.map((r) => <li key={r.k} data-k={r.k}>{r.name} <b>{r.v === null ? "" : p(r.v)}</b></li>)}
        {made.mid ? <li data-k="boll">Bollinger <b>{val(made.lo, on) === null ? "" : `${p(val(made.lo, on)!)} to ${p(val(made.up, on)!)}`}</b></li> : null}
      </ul>
    );
  };

  const over = (g: Geo) => (
    <>
      {made.ema9 || made.ema21 || made.ema50 || made.mid ? (
        <svg className="ti-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {made.up && made.lo ? <Band c={c} g={g} up={made.up} lo={made.lo} mid={made.mid} /> : null}
          {(["ema50", "ema21", "ema9"] as const).map((k) => (made[k] ? <path key={k} data-k={k} d={pathOf(made[k], c, g, g.y)} /> : null))}
        </svg>
      ) : null}
      <Lines g={g} c={c} lines={lines} p={p} draw={draw} tool={tool} sel={sel} onSel={setSel} onAdd={add} onChange={(i, d) => put(lines.map((x, j) => (j === i ? d : x)))} onDrop={drop} onStop={stop} />
    </>
  );
  const under = (g: Geo, on: number | null) => (
    <>
      {made.rsi ? <Rsi g={g} c={c} on={on} row={made.rsi} now={val(made.rsi, on)} /> : null}
      {made.bars && made.line && made.signal ? <Macd g={g} c={c} on={on} line={made.line} signal={made.signal} bars={made.bars} now={val(made.bars, on)} /> : null}
    </>
  );
  return { aside, tools: { over, under, panes: inds.filter((k) => PANES.includes(k)).length, bar, key: keys } };
}

function Band({ c, g, up, lo, mid }: { c: readonly SubCandle[]; g: Geo; up: Row; lo: Row; mid: Row | undefined }) {
  const has = c.flatMap((k, i) => (up[i] === null || lo[i] === null ? [] : [i]));
  const dot = (i: number, row: Row) => `${g.x(at(c[i], g)).toFixed(2)} ${g.y(row[i]!).toFixed(2)}`;
  if (!has.length) return null;
  return (
    <>
      <path data-k="band" d={`M${has.map((i) => dot(i, up)).join("L")}L${[...has].reverse().map((i) => dot(i, lo)).join("L")}Z`} />
      {[up, mid, lo].map((row, i) => <path key={i} data-k="boll" d={pathOf(row, c, g, g.y)} />)}
    </>
  );
}

const Cross = ({ g, on }: { g: Geo; on: number | null }) => (on === null ? null : <path data-k="cross" d={`M${g.x(g.t0 + (on + 0.5) * g.step)} 0V100`} />);
type Pane = { g: Geo; c: readonly SubCandle[]; on: number | null; now: number | null };

const rsiY = (v: number) => 96 - v * 0.92;
const RsiPlot = memo(function RsiPlot({ g, c, row }: { g: Geo; c: readonly SubCandle[]; row: Row }) {
  return (
    <>
      <rect x="0" width="100" y={rsiY(70)} height={rsiY(30) - rsiY(70)} />
      <path data-k="ema21" d={pathOf(row, c, g, rsiY)} />
    </>
  );
});
function Rsi({ g, c, on, row, now }: Pane & { row: Row }) {
  return (
    <>
      <div className="ti-pane" role="img" aria-label={`RSI ${now === null ? "not known yet" : Math.round(now)}`}>
        <svg className="ti-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <RsiPlot g={g} c={c} row={row} />
          <Cross g={g} on={on} />
        </svg>
        <b>RSI <i data-tone={now === null ? undefined : now >= 70 ? "dn" : now <= 30 ? "up" : undefined}>{now === null ? "" : now.toFixed(0)}</i></b>
      </div>
      <div className="ti-side" aria-hidden="true"><span style={{ top: `${rsiY(70)}%` }}>70</span><span style={{ top: `${rsiY(30)}%` }}>30</span></div>
    </>
  );
}

type MacdRows = { line: Row; signal: Row; bars: Row };
const macdY = ({ line, signal, bars }: MacdRows) => {
  const all = [...line, ...signal, ...bars].map((v) => v ?? 0);
  const [hi, lo] = [Math.max(1e-12, ...all), Math.min(0, ...all)];
  return (v: number) => 8 + ((hi - v) / (hi - lo)) * 84;
};
const MacdPlot = memo(function MacdPlot({ g, c, line, signal, bars }: { g: Geo; c: readonly SubCandle[] } & MacdRows) {
  const y = macdY({ line, signal, bars });
  const w = 64 / g.n;
  return (
    <>
      {c.map((k, i) => (bars[i] === null ? null : <rect key={k[0]} className={bars[i]! >= 0 ? "up" : "dn"} x={g.x(at(k, g)) - w / 2} width={w} y={Math.min(y(0), y(bars[i]!))} height={Math.max(0.6, Math.abs(y(bars[i]!) - y(0)))} />))}
      <path data-k="ema21" d={pathOf(line, c, g, y)} />
      <path data-k="ema9" d={pathOf(signal, c, g, y)} />
    </>
  );
});
function Macd({ g, c, on, line, signal, bars, now }: Pane & MacdRows) {
  const zero = useMemo(() => macdY({ line, signal, bars })(0), [line, signal, bars]);
  return (
    <>
      <div className="ti-pane" role="img" aria-label={`MACD ${now === null ? "not known yet" : now >= 0 ? "above its signal line" : "below its signal line"}`}>
        <svg className="ti-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <MacdPlot g={g} c={c} line={line} signal={signal} bars={bars} />
          <Cross g={g} on={on} />
        </svg>
        <b>MACD <i data-tone={now === null ? undefined : now >= 0 ? "up" : "dn"}>{now === null ? "" : now >= 0 ? "Building" : "Fading"}</i></b>
      </div>
      <div className="ti-side" aria-hidden="true"><span style={{ top: `${zero}%` }}>0</span></div>
    </>
  );
}

// ---------- what was drawn

/** What the finger holds. `now`: how it is as it moves; a quick tap is over before the screen has caught up. */
type Grip = { id: number; from: { x: number; y: number }; was: Drawn; part: "a" | "b" | "all"; i: number | null; now: Drawn | null };
type LinesProps = {
  g: Geo; c: readonly SubCandle[]; lines: readonly Drawn[]; p: (v: number) => string; draw: boolean; tool: Tool | null; sel: number | null;
  onSel: (i: number | null) => void; onAdd: (d: Drawn) => void; onChange: (i: number, d: Drawn) => void; onDrop: () => void; onStop: () => void;
};
function Lines({ g, c, lines, p, draw, tool, sel, onSel, onAdd, onChange, onDrop, onStop }: LinesProps) {
  const box = useRef<HTMLDivElement>(null);
  const grip = useRef<Grip | null>(null);
  /** The one under the finger: new, or as it is being moved. `i` null: new. */
  const [live, setLive] = useState<{ d: Drawn; i: number | null; open?: true } | null>(null);
  const [tall, setTall] = useState(288);
  const any = lines.length > 0 || draw;
  useEffect(() => {
    if (!any || !box.current) return;
    const o = new ResizeObserver(([r]) => setTall(r.contentRect.height));
    o.observe(box.current);
    return () => o.disconnect();
  }, [any]);
  const show = (d: Drawn, i: number | null) => {
    if (grip.current) grip.current.now = d;
    setLive({ d, i });
  };
  const spot = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { at: { x: e.clientX - r.left, y: e.clientY - r.top }, s: { w: r.width, h: r.height } };
  };
  const pin = (e: PointerEvent) => {
    const { at: a, s } = spot(e);
    return pinTo(a, g, s, c);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { at: a, s } = spot(e);
    if (tool) {
      const [t, v] = pin(e);
      // the second tap of two: the first end is there already
      const was: Drawn = live?.open && live.d[0] === tool && live.d[0] !== "level" ? [tool as "line", live.d[1], live.d[2], t, v] : tool === "level" ? ["level", v] : [tool, t, v, t, v];
      grip.current = { id: e.pointerId, from: a, was, part: "b", i: null, now: null };
      show(was, null);
      return;
    }
    // an end of the one that is picked first, then whatever is nearest
    const ends = sel !== null && lines[sel] ? endsOf(lines[sel], g, s) : [];
    const end = ends.findIndex((q) => Math.hypot(q.x - a.x, q.y - a.y) < 24);
    if (sel !== null && end >= 0) {
      grip.current = { id: e.pointerId, from: a, was: lines[sel], part: end ? "b" : "a", i: sel, now: null };
      return;
    }
    let best = -1;
    let by = 20;
    lines.forEach((d, i) => {
      const far = farFrom(d, a, g, s) - (i === sel ? 4 : 0);
      if (far < by) [best, by] = [i, far];
    });
    onSel(best < 0 ? null : best);
    grip.current = best < 0 ? null : { id: e.pointerId, from: a, was: lines[best], part: "all", i: best, now: null };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const k = grip.current;
    if (!draw) return;
    e.stopPropagation();
    if (!k || k.id !== e.pointerId) return;
    const { at: a, s } = spot(e);
    const [t, v] = pin(e);
    const w = k.was;
    if (k.i !== null && Math.hypot(a.x - k.from.x, a.y - k.from.y) < 4 && !k.now) return;
    if (w[0] === "level") show(["level", v], k.i);
    else if (k.part === "b") show([w[0], w[1], w[2], t, v], k.i);
    else if (k.part === "a") show([w[0], t, v, w[3], w[4]], k.i);
    else show(shift(w, Math.round((((a.x - k.from.x) / s.w) * g.n)) * g.step, g.price((a.y / s.h) * 100) - g.price((k.from.y / s.h) * 100)), k.i);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const k = grip.current;
    grip.current = null;
    if (!k || k.id !== e.pointerId || !k.now) return;
    const d = k.now;
    if (k.i !== null) onChange(k.i, d);
    else if (d[0] !== "level" && d[1] === d[3] && Math.abs(d[2] - d[4]) / d[2] < 0.002) return setLive({ d, i: null, open: true });
    else onAdd(d);
    setLive(null);
  };
  const off = () => {
    grip.current = null;
    setLive(null);
  };
  /** The same with a keyboard: Enter puts the chosen tool on the chart, the arrows move what is picked. */
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") return onStop();
    if (e.key === "Delete" || e.key === "Backspace") return onDrop();
    const last = c[c.length - 1];
    if (e.key === "Enter" && tool && last) {
      const t = (x: number) => g.t0 + (Math.floor(g.n * x) + 0.5) * g.step;
      return onAdd(tool === "level" ? ["level", last[4]] : [tool, t(0.25), g.price(60), t(0.75), g.price(30)]);
    }
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d || sel === null || !lines[sel]) return;
    e.preventDefault();
    onChange(sel, shift(lines[sel], d[0] * g.step, g.price(d[1]) - g.price(0)));
  };
  const all = live && live.i === null ? [...lines, live.d] : lines.map((d, i) => (live?.i === i ? live.d : d));
  if (!all.length && !draw) return null;
  const on = live ? (live.i ?? lines.length) : sel;
  return (
    <div
      ref={box}
      className="ti-lines"
      data-draw={draw ? "" : undefined}
      {...(draw ? { tabIndex: 0, role: "application", "aria-label": "Drawing on the chart. Enter puts the chosen tool on it, the arrow keys move a line, Delete takes it off, Escape ends." } : { "aria-hidden": true })}
      onPointerDown={draw ? down : undefined}
      onPointerMove={draw ? move : undefined}
      onPointerUp={draw ? up : undefined}
      onPointerCancel={draw ? off : undefined}
      onKeyDown={draw ? key : undefined}
    >
      <svg className="ti-svg" width="100%" height="100%" aria-hidden="true">
        {all.map((d, i) => <Shape key={i} d={d} g={g} on={i === on} />)}
      </svg>
      {all.map((d, i) => <Words key={i} d={d} g={g} p={p} on={i === on} draw={draw} gap={1700 / tall} />)}
    </div>
  );
}

const pc = (v: number) => `${v}%`;
function Shape({ d, g, on }: { d: Drawn; g: Geo; on: boolean }) {
  if (d[0] === "level") return <line className="ti-l" data-on={on ? "" : undefined} x1="0" x2="100%" y1={pc(g.y(d[1]))} y2={pc(g.y(d[1]))} />;
  const [, t1, p1, t2, p2] = d;
  if (d[0] === "fib") {
    const x = Math.min(g.x(t1), g.x(t2));
    return <>{FIBS.map((r) => <line key={r} className="ti-f" data-main={r === 0 || r === 1 || r === 0.618 ? "" : undefined} x1={pc(x)} x2="100%" y1={pc(g.y(fibPrice(p1, p2, r)))} y2={pc(g.y(fibPrice(p1, p2, r)))} />)}</>;
  }
  const far = onward(d, g);
  const right = t1 <= t2 ? [t2, p2] : [t1, p1];
  return (
    <>
      <line className="ti-l" data-on={on ? "" : undefined} x1={pc(g.x(t1))} y1={pc(g.y(p1))} x2={pc(g.x(t2))} y2={pc(g.y(p2))} />
      {far ? <line className="ti-l ti-on" x1={pc(g.x(right[0]))} y1={pc(g.y(right[1]))} x2={pc(far.x)} y2={pc(far.y)} /> : null}
    </>
  );
}

/** The prices beside a line, and its two ends while it can be moved. */
function Words({ d, g, p, on, draw, gap }: { d: Drawn; g: Geo; p: (v: number) => string; on: boolean; draw: boolean; /** The least room between two of them, in percent. */ gap: number }) {
  const inside = (v: number) => v > 1 && v < 99;
  const ends = draw && on && d[0] !== "level" ? [[d[1], d[2]], [d[3], d[4]]].map(([t, v], i) => <i key={i} className="ti-end" style={{ left: pc(g.x(t)), top: pc(g.y(v)) }} />) : null;
  if (d[0] === "level") return inside(g.y(d[1])) ? <b className="ti-tag" style={{ top: pc(g.y(d[1])) }}>{p(d[1])}</b> : null;
  if (d[0] === "line") return ends;
  const x = Math.min(g.x(d[1]), g.x(d[3]));
  // the ones that matter most first, and none on top of another
  const shown: number[] = [];
  for (const r of [0, 1, 0.618, 0.5, 0.382, 0.236, 0.786]) {
    const y = g.y(fibPrice(d[2], d[4], r));
    if (inside(y) && shown.every((q) => Math.abs(g.y(fibPrice(d[2], d[4], q)) - y) >= gap)) shown.push(r);
  }
  return <>{shown.map((r) => <span key={r} className="ti-fib" style={{ left: `calc(${Math.min(x, 60)}% + 12px)`, top: pc(g.y(fibPrice(d[2], d[4], r))) }}>{r} <b>{p(fibPrice(d[2], d[4], r))}</b></span>)}{ends}</>;
}

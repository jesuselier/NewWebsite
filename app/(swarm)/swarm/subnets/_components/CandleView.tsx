"use client";

import { memo, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { signedPct } from "@/lib/hub/format";
import { DAY, HOUR, type SubCandle } from "@/lib/hub/subnetCandles";
import type { Geo } from "@/lib/hub/chartTools";
import { axisTicks, monthYear } from "@/lib/hub/subnetView";
import Pick from "./Pick";

const ET = "America/New_York";
const day = (t: number, zone: string) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: zone });
const hour = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", timeZone: ET });

/** When a candle ran, in words: "Dec 21" for a day, "Dec 21, 3 PM to 7 PM ET" for hours, "Dec 14 to Dec 20, 2026" for more. */
function when(t: number, step: number): string {
  if (step > DAY) return `${day(t, "UTC")} to ${day(t + step - DAY, "UTC")}, ${new Date(t + step - DAY).getUTCFullYear()}`;
  if (step >= DAY) return day(t, "UTC");
  const end = t + step;
  const over = day(t, ET) === day(end, ET) ? "" : `${day(end, ET)}, `;
  return `${day(t, ET)}, ${hour(t)} to ${over}${hour(end)} ET`;
}

/** The candles' share of the plot when the bars of what was traded take the rest. */
const OVER_BARS = 80;

/** One range: what a candle covers, the words for it, and a date under every so many candles (`every`). */
export type ViewRange<K extends string> = { key: K; label: string; /** Its name on a small phone, where a chart's tools stand next to the ranges. */ short?: string; step: number; each: string; words: string; every: number };

type Props<K extends string> = {
  name: string;
  ranges: readonly ViewRange<K>[];
  range: K;
  onRange: (key: K) => void;
  candles: readonly SubCandle[] | null;
  /** The price the range started at, when it is known better than from its first candle. */
  open: number | null;
  /** A price as the scale has it, the same with its unit, and an amount traded. */
  p: (v: number) => string;
  full: (v: number) => string;
  amount: (v: number) => string;
  aside?: ReactNode;
  children?: ReactNode;
  /** The Terminal's tools (terminal/_components/ChartTools.tsx): over the candles, under them on the same dates, how many
   * of those panels there are, and what stands in the read-out's place while a member draws. */
  tools?: { over: (g: Geo) => ReactNode; under: (g: Geo, sel: number | null) => ReactNode; panes: number; bar: ReactNode; key: (sel: number | null) => ReactNode };
};

const NONE: readonly SubCandle[] = [];

/** Where everything on the chart goes, in percent: the same until the candles change. */
function measure(c: readonly SubCandle[], step: number, every: number) {
  const n = c.length ? Math.round((c[c.length - 1][0] - c[0][0]) / step) + 1 : 0;
  const slot = (t: number) => Math.round((t - c[0][0]) / step);
  const x = (i: number) => ((i + 0.5) / n) * 100;
  let hi = -Infinity;
  let lo = Infinity;
  let vmax = 0;
  for (const k of c) {
    hi = Math.max(hi, k[2]);
    lo = Math.min(lo, k[3]);
    vmax = Math.max(vmax, k[5] ?? 0);
  }
  const TOP = vmax ? OVER_BARS : 100;
  const pad = (hi - lo) * 0.07 || hi * 0.02;
  const y = (v: number) => TOP - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * TOP;
  const w = (n < 32 ? 46 : 64) / n;
  const ticks = c.length ? axisTicks(lo - pad * 0.3, hi + pad * 0.3, 4) : [];
  const xs: { i: number; text: string }[] = [];
  for (let i = n - 1 - Math.ceil(n / 24); i >= n / 30; i -= every) {
    const t = c[0][0] + i * step;
    xs.push({ i, text: step <= HOUR ? hour(t) : step > DAY ? monthYear(t) : day(t, step >= DAY ? "UTC" : ET) });
  }
  // a time and a price to their place and back, for what a member draws
  const at = (t: number) => ((t - c[0][0]) / (n * step)) * 100;
  const time = (v: number) => c[0][0] + (v / 100) * n * step;
  const price = (v: number) => lo - pad + ((TOP - v) / TOP) * (hi - lo + 2 * pad);
  return { n, hi, lo, vmax, slot, x, y, w, ticks, xs, at, time, price };
}
type Places = ReturnType<typeof measure>;

function Candle({ k, m: { slot, x, y, w, vmax } }: { k: SubCandle; m: Places }) {
  const i = slot(k[0]);
  // a body with no height is not drawn at all
  const tall = Math.max(0.1, Math.abs(y(k[1]) - y(k[4])));
  const v = k[5] === null || !vmax ? 0 : (k[5] / vmax) * 15;
  return (
    <g className={k[4] >= k[1] ? "up" : "dn"}>
      <line className="cc-w" x1={`${x(i)}%`} x2={`${x(i)}%`} y1={`${y(k[2])}%`} y2={`${y(k[3])}%`} />
      <rect className="cc-b" x={`${x(i) - w / 2}%`} width={`${w}%`} y={`${y(Math.max(k[1], k[4]))}%`} height={`${tall}%`} />
      <rect className="cc-v" x={`${x(i) - w / 2}%`} width={`${w}%`} y={`${100 - v}%`} height={`${v}%`} />
    </g>
  );
}
/** All of them, drawn again only when one changed: pointing dims the lot at once and draws the one pointed at on top
 * (Dec 29, 2026: every candle was drawn again at every step of the finger, up to 180 of them). */
const Candles = memo(function Candles({ c, m }: { c: readonly SubCandle[]; m: Places }) {
  return <g className="cc-in">{c.map((k) => <Candle key={k[0]} k={k} m={m} />)}</g>;
});

/**
 * Candlesticks, for the subnets' chart (CandleChart.tsx) and TAO's (price/_components/TaoChart.tsx, Dec 28, 2026).
 * Everything is placed in percent, so the server's HTML is the finished chart at every width. Pointing at a candle (or
 * sliding a finger, or the arrow keys) reads it out.
 */
export default function CandleView<K extends string>({ name, ranges, range, onRange, candles, open, p, full, amount, aside, children, tools }: Props<K>) {
  const [at, setAt] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const spec = ranges.find((r) => r.key === range)!;
  const pick = (key: K) => {
    onRange(key);
    setAt(null);
  };
  const c = candles ?? NONE;
  const m = useMemo(() => measure(c, spec.step, spec.every), [c, spec.step, spec.every]);
  const { n, hi, lo, vmax, x, y, slot, ticks, xs } = m;
  const sel = at !== null && c[at] ? c[at] : null;
  const last = c.at(-1);
  const first = c[0];
  const change = first && last ? last[4] / (open ?? first[1]) - 1 : null;
  const dir = (v: number) => (v >= 0 ? "up" : "dn");

  // the scale leaves out a price the one now would stand on: on the Terminal the same room is more of the height
  const near = tools ? (tools.panes ? 10 : 7) : 5;
  const geo = useMemo((): Geo | null => (c.length ? { n: m.n, t0: c[0][0], step: spec.step, x: m.at, y: m.y, time: m.time, price: m.price } : null), [c, m, spec.step]);
  // what lies over the candles does not change while one is pointed at
  const over = useMemo(() => (geo && tools ? tools.over(geo) : null), [geo, tools]);

  const find = (e: PointerEvent) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || !n) return;
    const i = Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n)));
    let best = 0;
    c.forEach((k, j) => {
      if (Math.abs(slot(k[0]) - i) < Math.abs(slot(c[best][0]) - i)) best = j;
    });
    setAt(best);
  };
  const key = (e: KeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.key === "Escape") setAt(null);
    if (!d || !c.length) return;
    e.preventDefault();
    setAt((v) => Math.min(c.length - 1, Math.max(0, (v ?? c.length - 1) + (v === null ? 0 : d))));
  };

  return (
    <div className="cc">
      <div className="cc-top">
        <Pick label="How far back" value={range} options={ranges} onPick={pick} wide />
        {aside}
      </div>
      {c.length ? (
        <>
          {tools?.bar ?? <dl className="cc-read" data-on={sel ? "" : undefined} aria-live="off">
            {sel ? (
              <>
                <div className="cc-when">
                  <dt>{when(sel[0], spec.step)}</dt>
                  <dd className={dir(sel[4] / sel[1] - 1)}>{signedPct(sel[4] / sel[1] - 1)}</dd>
                </div>
                <div><dt>Opened</dt><dd>{p(sel[1])}</dd></div>
                <div><dt>Highest</dt><dd>{p(sel[2])}</dd></div>
                <div><dt>Lowest</dt><dd>{p(sel[3])}</dd></div>
                <div><dt>{sel === last ? "Now" : "Closed"}</dt><dd>{p(sel[4])}</dd></div>
                {vmax ? <div className="cc-tr"><dt>Traded</dt><dd>{sel[5] === null ? "Not known" : amount(sel[5])}</dd></div> : null}
              </>
            ) : (
              <>
                <div className="cc-when">
                  <dt>{spec.words.replace("the last", "Last")}</dt>
                  <dd className={dir(change ?? 0)}>{signedPct(change)}</dd>
                </div>
                <div><dt>Highest</dt><dd>{p(hi)}</dd></div>
                <div><dt>Lowest</dt><dd>{p(lo)}</dd></div>
                <div className="cc-tr"><dt>Each candle</dt><dd>{spec.each}</dd></div>
              </>
            )}
          </dl>}
          {tools?.key(sel ? at : null)}
          <div className="cc-box" data-panes={tools?.panes || undefined}>
            <div
              ref={plot}
              className="cc-plot"
              tabIndex={0}
              role="img"
              aria-label={`${name} price, ${spec.words}, one candle for every ${spec.each}: ${signedPct(change)}, highest ${full(hi)}, lowest ${full(lo)}, now ${last ? full(last[4]) : ""}. Use the arrow keys to read a candle.`}
              onPointerDown={find}
              onPointerMove={find}
              onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}
              onBlur={() => setAt(null)}
              onKeyDown={key}
            >
              <svg className="cc-svg" width="100%" height="100%" aria-hidden="true">
                {ticks.map((t) => (
                  <line key={t} className="cc-grid" x1="0" x2="100%" y1={`${y(t)}%`} y2={`${y(t)}%`} />
                ))}
                <g className="cc-all" data-dim={sel ? "" : undefined}><Candles key={`${range}${first[1]}`} c={c} m={m} /></g>
                {last ? <line className={`cc-line ${dir(last[4] - last[1])}`} x1="0" x2="100%" y1={`${y(last[4])}%`} y2={`${y(last[4])}%`} /> : null}
              </svg>
              {sel ? (
                // a drawing of its own: the browser places all of one again when anything in it moves
                <svg className="cc-svg cc-on" width="100%" height="100%" aria-hidden="true">
                  <Candle k={sel} m={m} />
                  <line className="cc-cross" x1={`${x(slot(sel[0]))}%`} x2={`${x(slot(sel[0]))}%`} y1="0" y2="100%" />
                </svg>
              ) : null}
              {last ? <span className={`cc-glow ${dir(last[4] - last[1])}`} style={{ left: `${x(slot(last[0]))}%`, top: `${y(last[4])}%` }} /> : null}
              {over}
            </div>
            <div className="cc-y" aria-hidden="true">
              {ticks.map((t) => (last && Math.abs(y(t) - y(last[4])) < near ? null : <span key={t} style={{ top: `${y(t)}%` }}>{p(t)}</span>))}
              {last ? <b className={dir(last[4] - last[1])} style={{ top: `${y(last[4])}%` }}>{p(last[4])}</b> : null}
            </div>
            {geo && tools ? tools.under(geo, sel ? at : null) : null}
            <div className="cc-x" aria-hidden="true">
              {xs.map((k) => (
                <span key={k.i} style={{ left: `${x(k.i)}%` }}>{k.text}</span>
              ))}
            </div>
          </div>
        </>
      ) : null}
      {children}
    </div>
  );
}

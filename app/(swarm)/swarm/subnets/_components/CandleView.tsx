"use client";

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { etClock, etDay, moveTone, newYork, signedPct, utcDay } from "@/lib/hub/format";
import { DAY, HOUR, MINUTE, type SubCandle } from "@/lib/hub/subnetCandles";
import { spots, type Geo } from "@/lib/hub/chartTools";
import { dateMarks } from "@/lib/hub/pastChart";
import { axisTicks, monthYear } from "@/lib/hub/subnetView";
import Safe from "../../terminal/_components/Safe";
import Frames from "./Frames";
import Pick from "./Pick";
import { FACE_PX, MARK_PX, markAt, MarkStack, TradeKey, type Tip } from "./TradeMark";
import { useRoam, type Roam, type Spot } from "./useRoam";
import { useRoom } from "./useRoom";

const ET = "America/New_York";
const day = (t: number, zone: string) => (zone === ET ? etDay(t) : utcDay(t));
/** "3 PM", with its minutes "3:04 PM", never broken over two lines. */
const hour = (t: number, minutes = false) => etClock(t).replace(minutes ? " ET" : /:\d\d| ET/g, "").replace(" ", "\u00a0");

/** When a candle ran, in words: "Dec 21" for a day, "Dec 21, 3 PM to 7 PM ET" for hours, "Dec 21, 3:04 PM ET" for a minute, "Dec 14 to Dec 20, 2026" for more. */
function when(t: number, step: number): string {
  if (step > DAY) return `${day(t, "UTC")} to ${day(t + step - DAY, "UTC")}, ${new Date(t + step - DAY).getUTCFullYear()}`;
  if (step >= DAY) return day(t, "UTC");
  if (step === MINUTE) return `${day(t, ET)}, ${hour(t, true)} ET`;
  if (step < HOUR) return minutes(t, t + step);
  const end = t + step;
  const over = day(t, ET) === day(end, ET) ? "" : `${day(end, ET)}, `;
  return `${day(t, ET)}, ${hour(t)} to ${over}${hour(end)} ET`;
}

/** "Dec 21, 3:30 PM to 4:00 PM ET". */
const minutes = (t0: number, t1: number) => `${day(t0, ET)}, ${hour(t0, true)} to ${day(t0, ET) === day(t1, ET) ? "" : `${day(t1, ET)}, `}${hour(t1, true)} ET`;

/** What a window over the candles shows: "Aug 3 to Aug 10, 2026", and of less than a day its hours. */
function stretch(t0: number, t1: number, step: number): string {
  if (step < HOUR && t1 - t0 < DAY) return minutes(t0, t1);
  const zone = step >= DAY ? "UTC" : ET;
  const [a, b] = [day(t0, zone), day(t1 - 1, zone)];
  const [y0, y1] = [t0, t1 - 1].map((t) => (zone === ET ? newYork(t) : new Date(t)).getUTCFullYear());
  return a === b && y0 === y1 ? `${b}, ${y1}` : `${a}${y0 === y1 ? "" : `, ${y0}`} to ${b}, ${y1}`;
}

/** The candles' share of the plot when the bars of what was traded take the rest, and how tall the tallest of those is. */
const OVER_BARS = 80;
const BARS = 18;

/** One range: what a candle covers, the words for it, and a date under every so many candles (`every`; the Terminal's have their dates by the clock). */
export type ViewRange<K extends string> = { key: K; label: string; /** Its name on a small phone, where a chart's tools stand next to the ranges. */ short?: string; step: number; each: string; words: string; every?: number };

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
  /** What stands before the ranges, which then have the row's right end. */
  lead?: ReactNode;
  children?: ReactNode;
  /** The Terminal's tools (terminal/_components/ChartTools.tsx): over the candles, under them on the same dates, how many
   * of those panels there are, and what stands in the read-out's place while a member draws. */
  tools?: { over: (g: Geo) => ReactNode; under: (g: Geo, sel: number | null) => ReactNode; panes: number; bar: ReactNode; key: (sel: number | null) => ReactNode };
  /** The part of a longer chart in sight, for one that is dragged and zoomed (the Terminal's, useRoam.ts): `candles` are the ones in it. */
  roam?: Roam;
  /** The member's own trades (the Portfolio's, lib/hub/walletBook.ts): when, and whether it was an entry; or, with a `face`,
   * when somebody spoke of this subnet (`voice`: each has a face of their own). And the card about those at a mark, by their
   * places in `marks`, that stands at `x` of a hundred. */
  marks?: readonly { t: number; buy: boolean; face?: ReactNode; voice?: string }[];
  card?: (on: readonly number[], x: number, low: boolean) => ReactNode;
  /** The Terminal's: the time frame is one button (Frames.tsx), and the read-out says O, H, L, C. */
  frames?: boolean;
  /** What was traded is still being read: its bars' place is kept, or the candles would move when they come. */
  traded?: boolean;
};

/** A candle's number by its name, or by its letter where the chart is narrow (subnets.css .cc-s). */
/** What a stretch is called; a phone leaves out "Last" and the one year. */
const Said = ({ words }: { words: string }) => {
  const [, last, line, year] = words.match(/^(Last )?(.*?)(, \d{4})?$/)!;
  return <>{last ? <span className="cc-wl">{last}</span> : null}{line}{year && !/, \d{4} /.test(line) ? <span className="cc-yr">{year}</span> : year}</>;
};
const Word = ({ long, short }: { long: string; short: string }) => <><span className="cc-l">{long}</span><span className="cc-s">{short}</span></>;

const NONE: readonly SubCandle[] = [];

/** Where everything on the chart goes, in percent: the same until the candles change. */
function measure(c: readonly SubCandle[], step: number, every: number, win: { t0: number; n: number } | null, traded: boolean) {
  const from = win ? win.t0 : (c[0]?.[0] ?? 0);
  const n = win ? win.n : c.length ? Math.round((c[c.length - 1][0] - from) / step) + 1 : 0;
  const slot = (t: number) => (win ? (t - from) / step : Math.round((t - from) / step));
  const x = (i: number) => ((i + 0.5) / n) * 100;
  let hi = -Infinity;
  let lo = Infinity;
  let vmax = 0;
  for (const k of c) {
    hi = Math.max(hi, k[2]);
    lo = Math.min(lo, k[3]);
    vmax = Math.max(vmax, k[5] ?? 0);
  }
  const bars = traded || vmax > 0;
  const TOP = bars ? OVER_BARS : 100;
  const pad = (hi - lo) * 0.07 || hi * 0.02;
  const y = (v: number) => TOP - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * TOP;
  const w = (n < 32 ? 46 : 64) / n;
  const ticks = c.length ? axisTicks(lo - pad * 0.3, hi + pad * 0.3, 4) : [];
  const xs: { i: number; text: string }[] = win ? dateMarks(from, n, step, 5) : [];
  if (!win) for (let i = n - 1 - Math.ceil(n / 24); i >= n / 30; i -= every) {
    const t = from + i * step;
    xs.push({ i, text: step <= HOUR ? hour(t) : step > DAY ? monthYear(t) : day(t, step >= DAY ? "UTC" : ET) });
  }
  // a time and a price to their place and back, for what a member draws
  const at = (t: number) => ((t - from) / (n * step)) * 100;
  const time = (v: number) => from + (v / 100) * n * step;
  const price = (v: number) => lo - pad + ((TOP - v) / TOP) * (hi - lo + 2 * pad);
  return { n, hi, lo, vmax, bars, slot, x, y, w, ticks, xs, at, time, price };
}
type Places = ReturnType<typeof measure>;

function Candle({ k, m: { slot, x, y, w, vmax } }: { k: SubCandle; m: Places }) {
  const i = slot(k[0]);
  // a body with no height is not drawn at all
  const tall = Math.max(0.1, Math.abs(y(k[1]) - y(k[4])));
  const v = k[5] === null || !vmax ? 0 : (k[5] / vmax) * BARS;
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

/** `i`: its candle, `k`: its trade. */
type At = { id: string; buy: boolean; face?: ReactNode; voice: string; x: number; y: number; i: number; k: number };
const NO_MARKS: readonly At[] = [];
/** Where the member got in and out: an entry under its candle, a sell over it, and over that who spoke of it. Each stands for all of its kind at one spot, and has the first one's name. */
const Marks = memo(function Marks({ all, on }: { all: readonly { at: At; on: At[][] }[]; on: string | null }) {
  return all.map(({ at: k, on: groups }) => {
    const [firsts, ids] = [groups.map((g) => g[0]), (buy: boolean) => ({ ids: groups.flatMap(([m]) => (!m.face && m.buy === buy ? [m.id] : [])) })];
    return <MarkStack key={k.id} x={k.x} y={k.y} sold={ids(false)} bought={ids(true)} said={firsts.flatMap(({ id, face }) => (face ? [{ id, face }] : []))} on={on} />;
  });
});

/** The price at the height of the mouse, across the chart and beside it. On its own: a mouse moves many times a second, and nothing else changes with it. */
function Level({ plot, price, y, p }: { plot: RefObject<HTMLDivElement | null>; price: (v: number) => number; y: { lo: number; hi: number }; p: (v: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    const move = (e: PointerEvent) => {
      const box = el.getBoundingClientRect();
      setAt(e.pointerType === "mouse" && !e.buttons ? Math.round(((e.clientY - box.top) / box.height) * 1000) / 10 : null);
    };
    const off = () => setAt(null);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", off);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", off);
    };
  }, [plot]);
  if (at === null || at < y.hi || at > y.lo) return null;
  return <span className="cc-level" style={{ top: `${at}%` }} aria-hidden="true"><b>{p(price(at))}</b></span>;
}

/**
 * Candlesticks, for the subnets' chart (CandleChart.tsx) and TAO's (price/_components/TaoChart.tsx, Dec 28, 2026).
 * Everything is placed in percent, so the server's HTML is the finished chart at every width. Pointing at a candle (or
 * sliding a finger, or the arrow keys) reads it out.
 */
function Chart<K extends string>({ name, ranges, range, onRange, candles, open, p, full, amount, aside, lead, children, tools, roam, marks, card, frames, traded = false }: Props<K>) {
  const [at, setAt] = useState<number | null>(null);
  /** The trade's circle that is pointed at. */
  const [tip, setTip] = useState<Tip | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const spec = ranges.find((r) => r.key === range)!;
  const clear = () => {
    setAt(null);
    setTip(null);
  };
  const pick = (key: K) => {
    onRange(key);
    clear();
  };
  const c = candles ?? NONE;
  const [t0, wide] = [roam?.t0, roam?.n];
  const m = useMemo(() => measure(c, spec.step, spec.every ?? 1, t0 === undefined || wide === undefined ? null : { t0, n: wide }, traded), [c, spec.step, spec.every, t0, wide, traded]);
  const { n, hi, lo, bars, x, y, slot, ticks, xs } = m;
  const sel = at !== null && c[at] ? c[at] : null;
  const last = c.at(-1);
  const first = c[0];
  const change = first && last ? last[4] / (open ?? first[1]) - 1 : null;
  const dir = (v: number) => (v >= 0 ? "up" : "dn");
  /** The newest candle is in sight: its price is the one now. */
  const now = !roam || roam.live ? last : undefined;
  const words = roam?.shown ? stretch(...roam.shown, spec.step) : null;
  const said = words ?? spec.words.replace("the last", "Last").replace("since", "Since");

  const geo = useMemo((): Geo | null => (c.length ? { n: m.n, step: spec.step, x: m.at, y: m.y, time: m.time, price: m.price } : null), [c, m, spec.step]);
  // what lies over the candles does not change while one is pointed at
  const over = useMemo(() => (geo && tools ? tools.over(geo) : null), [geo, tools]);

  const all = useMemo((): readonly At[] => (marks?.length ? marks.flatMap(({ t, buy, face, voice = "" }, k) => {
    const i = c.findLastIndex((x) => x[0] <= t);
    return i >= 0 && t < c[i][0] + spec.step ? [{ id: `${t}${buy}${voice}`, buy, face, voice, i, k, x: m.x(m.slot(c[i][0])), y: m.y(c[i][buy ? 3 : 2]) }] : [];
  }) : NO_MARKS), [marks, c, m, spec.step]);
  const { least } = useRoom(plot, all.length > 0, all.some((x) => x.face) ? FACE_PX : MARK_PX);
  const placed = useMemo(() => [true, false].flatMap((buy) => spots(all.filter((m) => m.buy === buy), least, (m) => m.voice)), [all, least]);
  /** What one circle stands for, the first of them the one it is named after. */
  const group = (id: string | undefined) => placed.flatMap((s) => s.on).find((g) => g[0].id === id);
  const on = sel && tip !== null ? group(tip.id) : undefined;

  const find = (e: Spot) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || !n) return;
    const i = Math.min(n - 1, Math.max(0, roam ? ((e.clientX - box.left) / box.width) * n - 0.5 : Math.floor(((e.clientX - box.left) / box.width) * n)));
    let best = 0;
    c.forEach((k, j) => {
      if (Math.abs(slot(k[0]) - i) < Math.abs(slot(c[best][0]) - i)) best = j;
    });
    // on a trade's circle it is that trade's candle, however narrow that one is
    const near = placed.length ? markAt(plot.current!, e) : null;
    setTip(near);
    setAt(group(near?.id)?.[0].i ?? best);
  };
  /** A tap with a candle read out puts it away; on another circle it goes on to that one. */
  const again = (e: Spot) => {
    const near = at !== null && placed.length ? markAt(plot.current!, e) : null;
    return at !== null && (near === null || near.id === tip?.id);
  };
  // while a member draws, a tap is the drawing's
  const hand = useRoam(plot, roam, { find: tools?.bar ? clear : find, clear, on: again });
  const key = (e: KeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (e.key === "Escape") clear();
    if (!d || !c.length) return;
    e.preventDefault();
    // past either side the window goes along
    if (roam && at === 0 && d < 0) return roam.move(1);
    if (roam && !roam.live && at === c.length - 1 && d > 0) return roam.move(-1);
    const next = at === null ? c.length - 1 : Math.min(c.length - 1, Math.max(0, at + d));
    setAt(next);
    const near = placed.flatMap((s) => s.on).find((g) => g[0].i === next)?.[0];
    setTip(near ? { id: near.id, low: near.y < 50 } : null);
  };

  return (
    <div className="cc">
      <div className="cc-top">
        {lead}
        {frames ? <Frames value={range} options={ranges} onPick={pick} /> : <Pick label="How far back" value={range} options={ranges} onPick={pick} wide />}
        {aside}
      </div>
      {c.length ? (
        <>
          {tools?.bar ?? <dl className="cc-read" data-on={sel ? "" : undefined} aria-live="off" onClick={sel ? clear : undefined}>
            {sel ? (
              <>
                <div className="cc-when">
                  <dt>{when(sel[0], spec.step)}</dt>
                  <dd className={moveTone(sel[4] / sel[1] - 1)}>{signedPct(sel[4] / sel[1] - 1)}</dd>
                </div>
                <div><dt>{frames ? "O" : <Word long="Opened" short="O" />}</dt><dd>{p(sel[1])}</dd></div>
                <div><dt>{frames ? "H" : <Word long="Highest" short="H" />}</dt><dd>{p(sel[2])}</dd></div>
                <div><dt>{frames ? "L" : <Word long="Lowest" short="L" />}</dt><dd>{p(sel[3])}</dd></div>
                <div><dt>{frames ? "C" : <Word long={sel === now ? "Now" : "Closed"} short="C" />}</dt><dd>{p(sel[4])}</dd></div>
                {bars ? <div className="cc-vo"><dt>{frames ? "Volume" : <Word long="Volume" short="V" />}</dt><dd>{sel[5] === null ? "Not known" : amount(sel[5])}</dd></div> : null}
              </>
            ) : (
              <>
                <div className="cc-when">
                  <dt><Said words={said} /></dt>
                  <dd className={moveTone(change ?? 0)}>{signedPct(change)}</dd>
                </div>
                <div><dt>{frames ? "High" : "Highest"}</dt><dd>{p(hi)}</dd></div>
                <div><dt>{frames ? "Low" : "Lowest"}</dt><dd>{p(lo)}</dd></div>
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
              aria-label={`${name} price, ${words ?? spec.words}, one candle for every ${spec.each}: ${signedPct(change)}, highest ${full(hi)}, lowest ${full(lo)}, ${now ? `now ${full(now[4])}` : `${full(last![4])} at its end`}. Use the arrow keys to read a candle${roam ? ", and to go further back" : ""}.`}
              data-roam={roam ? "" : undefined}
              onPointerDown={find}
              onPointerMove={find}
              onPointerLeave={(e) => e.pointerType === "mouse" && clear()}
              {...hand}
              onBlur={clear}
              onKeyDown={key}
            >
              <svg className="cc-svg" width="100%" height="100%" aria-hidden="true">
                {ticks.map((t) => (
                  <line key={t} className="cc-grid" x1="0" x2="100%" y1={`${y(t)}%`} y2={`${y(t)}%`} />
                ))}
                <g className="cc-all" data-dim={sel ? "" : undefined}><Candles key={roam ? roam.turn : `${range}${first[1]}`} c={c} m={m} /></g>
                {now ? <line className={`cc-line ${dir(now[4] - now[1])}`} x1="0" x2="100%" y1={`${y(now[4])}%`} y2={`${y(now[4])}%`} /> : null}
              </svg>
              {sel ? (
                // a drawing of its own: the browser places all of one again when anything in it moves
                <svg className="cc-svg cc-on" width="100%" height="100%" aria-hidden="true">
                  <Candle k={sel} m={m} />
                  <line className="cc-cross" x1={`${x(slot(sel[0]))}%`} x2={`${x(slot(sel[0]))}%`} y1="0" y2="100%" />
                </svg>
              ) : null}
              <Level plot={plot} price={m.price} y={{ hi: 0, lo: bars ? OVER_BARS : 100 }} p={p} />
              {over}
              {placed.length ? <Marks all={placed} on={tip?.id ?? null} /> : null}
              {on && card ? card(on.map((x) => x.k), on[0].x, tip!.low) : null}
              {roam && !roam.live ? (
                <button type="button" className="cc-back" aria-label="Back to now" onPointerDown={(e) => e.stopPropagation()} onClick={roam.back}>
                  Now<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3.5 7.5 8 3 12.5M8 3.5 12.5 8 8 12.5" /></svg>
                </button>
              ) : null}
            </div>
            <div className="cc-y" aria-hidden="true">
              {ticks.map((t) => <span key={t} style={{ top: `${y(t)}%`, "--far": now ? Math.abs(y(t) - y(now[4])).toFixed(2) : 99 } as CSSProperties}>{p(t)}</span>)}
              {now ? <b className={dir(now[4] - now[1])} style={{ top: `${y(now[4])}%` }}>{p(now[4])}</b> : null}
              {bars ? <i style={{ top: `${100 - BARS / 2}%` }}>Volume</i> : null}
            </div>
            {geo && tools ? tools.under(geo, sel ? at : null) : null}
            <div className="cc-x" aria-hidden="true">
              {xs.map((k) => (
                <span key={k.i} style={{ left: `${x(k.i)}%` }}>{k.text}</span>
              ))}
            </div>
          </div>
          {placed.length && !tools ? <TradeKey /> : null}
        </>
      ) : null}
      {children}
    </div>
  );
}

/** A chart that breaks says so in its own place, and the page round it goes on (Jan 1, 2027). */
export default function CandleView<K extends string>(props: Props<K>) {
  return <Safe of={props.name} box="cc cc-empty"><Chart {...props} /></Safe>;
}

"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { blockText, dayBars, dayLabel, midnightOf, nextDate, rateWindow, tau, type DayBar } from "@/lib/hub/burns";
import HowTo from "../../hub/_components/charts/HowTo";
import TableView from "../../hub/_components/charts/TableView";
import { useTip } from "../../hub/_components/charts/useTip";
import { atOf, useBurns } from "./burnsStore";

/** Days drawn: 30 on wide screens, the last 10 on phones (burns.css hides the older ones). */
const KEEP = 30;
const PHONE = 10;
/** While the counter is younger than a week, the week's later days show as dots with no number. */
const WEEK = 7;

/** A rounded top for the scale and its gridlines (1, 2, 2.5 or 5 times a power of ten, 4 or 5 lines). */
function scale(max: number): { top: number; ticks: number[] } {
  const m = Math.max(max, 1);
  const raw = m / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? 10 * p;
  const top = Math.ceil(m / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(v);
  return { top, ticks };
}

/** The tooltip's centre: over the day's column, kept inside the plot (the tooltip is at most 180 px wide here). */
function tipX(e: PointerEvent<HTMLDivElement>): number {
  const col = e.currentTarget;
  const w = col.parentElement ? col.parentElement.offsetWidth : 0;
  const x = col.offsetLeft + col.offsetWidth / 2;
  return w > 200 ? Math.min(Math.max(x, 90), w - 90) : x;
}

/** The day after a bar's day, "Dec 18" (a bar measured past its own midnight says to when). */
function nextDayLabel(b: DayBar): string {
  return dayLabel(midnightOf(nextDate(b.date)));
}

function xLabel(b: DayBar): string {
  return b.toClock ? `to ${b.toClock}` : b.fromClock ? `from ${b.fromClock}` : b.open ? "so far" : "";
}

/**
 * Burned by day (Inferno's coals): one bar per UTC day from the day rows (lib/hub/burns.ts dayBars), today's growing
 * with the chain, a solid reference line at the rate window's day, a tooltip per day and the same numbers as a table.
 * Heights are CSS percentages, so the server's HTML draws the chart without JavaScript. The coal's glow breathes only
 * while the chart is on screen.
 */
export default function ByDay() {
  const mid = useBurns((s) => s.mid);
  const rest = useBurns((s) => s.rest);
  const days = useBurns((s) => s.days);
  const bars = useMemo(() => dayBars(days.rows, atOf(mid)).slice(-KEEP), [days, mid]);
  const rate = useMemo(() => rateWindow(days.rows, atOf(rest)), [days, rest]);
  const ref = rate ? rate.aDay : null;
  const { top, ticks } = scale(Math.max(ref ?? 0, ...bars.map((b) => b.tao)));
  const future = Math.max(0, WEEK - bars.length);
  const plot = useRef<HTMLDivElement>(null);
  const { tip, setTip, plot: tipOn } = useTip();
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = plot.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((e) => setSeen(e.some((x) => x.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const hb = tip !== null ? bars[tip.i] : null;
  return (
    <section className="panel full" aria-labelledby="burns-days">
      <header className="p-head">
        <h2 className="p-title" id="burns-days">
          Burned by day
        </h2>
        <p className="p-meta">
          <span>UTC days, τ</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <div className="dc" data-seen={seen ? "" : undefined}>
            {/* the reference line's key, over the plot: on the line it sat on the newest full days' bar tops (each
                full day is close to the rate) and on their value labels */}
            {ref !== null ? (
              <p className="dc-key" aria-hidden="true">
                <i className="dc-key-l" />
                A day at this rate <b className="num">{tau(ref, 0)} τ</b>
              </p>
            ) : null}
            <div className="dc-plot" ref={plot} {...tipOn} aria-hidden="true">
              {ticks.map((v) => (
                <div key={v} className={v === 0 ? "dc-g base" : "dc-g"} style={{ bottom: `${(v / top) * 100}%` }}>
                  <span>{tau(v, 0)}</span>
                </div>
              ))}
              {ref !== null ? <div className="dc-ref" style={{ bottom: `${(ref / top) * 100}%` }} /> : null}
              <div className="dc-bars">
                {bars.map((b, i) => (
                  <div
                    key={b.date}
                    className={b.open ? "dc-col today" : "dc-col"}
                    data-far={i < bars.length - PHONE ? "" : undefined}
                    onPointerEnter={(e) => setTip({ i, x: tipX(e) })}
                  >
                    <div className="coal" style={{ height: `${(b.tao / top) * 100}%` }}>
                      <i className="coal-b" style={{ "--i": Math.max(0, i - bars.length + PHONE) } as CSSProperties} />
                      <span className="coal-v">{tau(b.tao, 0)}</span>
                    </div>
                  </div>
                ))}
                {Array.from({ length: future }, (_, i) => (
                  <div key={`f${i}`} className="dc-col dc-fut">
                    <i />
                  </div>
                ))}
              </div>
              {hb && tip !== null ? (
                <div className="tip show dc-tip" style={{ left: `${tip.x}px` }}>
                  <p className="tip-v">{tau(hb.tao, 2)} τ burned</p>
                  <p className="tip-n">
                    {hb.label}
                    {hb.toClock ? ` to ${nextDayLabel(hb)}, ${hb.toClock} UTC` : hb.fromClock ? ` from ${hb.fromClock} UTC` : hb.open ? " so far, UTC" : ", UTC"}
                  </p>
                  <div className="tip-rows">
                    <p className="tip-r nokey">
                      <b>Minted</b>
                      <span>{tau(hb.minted, 0)} τ</span>
                    </p>
                    <p className="tip-r nokey">
                      <b>Blocks</b>
                      <span>{blockText(hb.blocks)}</span>
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
            <div className="dc-x" aria-hidden="true">
              {bars.map((b, i) => (
                <div key={b.date} data-far={i < bars.length - PHONE ? "" : undefined}>
                  <b>{b.label}</b>
                  {xLabel(b)}
                </div>
              ))}
              {Array.from({ length: future }, (_, i) => (
                <div key={`f${i}`} />
              ))}
            </div>
          </div>
          <div className="c-more">
            <HowTo
              items={[
                { term: "A day", text: "TotalTaoBurned at the first block of the next UTC day less at the first block of this one." },
                { term: "Today", text: "From today's first block to the newest block." },
                { term: "Dec 16", text: "From the counter's first block, 9,737,441, at 20:41 UTC." },
                { term: "A day at this rate", text: "The burn rate panel's day: the line across the bars." },
                { term: "To a time", text: "Just after a UTC midnight, before the new day's first block is read, the day before is shown to the newest block." },
              ]}
            />
            <TableView
              caption="TAO burned by UTC day"
              columns={[{ label: "UTC day" }, { label: "Burned τ", numeric: true }, { label: "Minted τ", numeric: true }, { label: "Blocks", numeric: true }]}
              rows={[...bars].reverse().map((b) => [`${b.label}${xLabel(b) ? `, ${xLabel(b)}` : ""}`, tau(b.tao, 2), tau(b.minted, 2), blockText(b.blocks)])}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

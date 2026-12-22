"use client";

import { useState, type CSSProperties, type PointerEvent } from "react";
import { gammaShort, gammaUsd, type GammaBar } from "@/lib/hub/gamma";
import { axisSteps, dayTicks } from "@/lib/hub/charts/gammaDays";
import HowTo, { ChartMore } from "../../hub/_components/charts/HowTo";
import TableView from "../../hub/_components/charts/TableView";

/** Bars drawn: the newest 90 on wide screens, the newest 45 on phones (gamma.css hides the older ones). */
const KEEP = 90;
const PHONE = 45;

/** The tooltip's centre: over the bar, kept inside the plot (the tooltip is at most 200 px wide here). */
function tipX(e: PointerEvent<HTMLDivElement>): number {
  const col = e.currentTarget;
  const w = col.parentElement ? col.parentElement.offsetWidth : 0;
  const x = col.offsetLeft + col.offsetWidth / 2;
  return w > 200 ? Math.min(Math.max(x, 100), w - 100) : x;
}

/**
 * Bought by day: one bar per UTC day since gamma began, today's so far last, a tooltip per day with what was spent and
 * the subnet most was bought on (one subnet can make a day), and the same numbers as a table. Heights are CSS percentages, so the server's HTML draws the chart without JavaScript.
 */
export default function GammaDays({ bars: all, names }: { bars: GammaBar[]; names: Record<number, string> }) {
  const bars = all.slice(-KEEP);
  const [tip, setTip] = useState<{ i: number; x: number } | null>(null);
  if (!bars.length) return null;
  const { top, ticks } = axisSteps(Math.max(...bars.map((b) => b.bought)));
  const peak = bars.reduce((m, b, i) => (b.bought > bars[m].bought ? i : m), 0);
  const wide = dayTicks(bars.length, 8);
  const phone = dayTicks(Math.min(bars.length, PHONE), 4).map((i) => i + Math.max(0, bars.length - PHONE));
  const hb = tip ? bars[tip.i] : null;
  const nameOf = (n: number) => names[n] ?? `SN${n}`;
  const far = (i: number) => (i < bars.length - PHONE ? "" : undefined);
  return (
    <section className="panel full" aria-labelledby="gamma-days">
      <header className="p-head">
        <h2 className="p-title" id="gamma-days">
          Bought by day
        </h2>
        <p className="p-meta">
          <span>UTC days</span>
        </p>
      </header>
      <div className="p-body">
        <div className="c-body">
          <div className="gd">
            <div className="gd-plot" onPointerLeave={() => setTip(null)} aria-hidden="true">
              {ticks.map((v) => (
                <div key={v} className={v === 0 ? "gd-g base" : "gd-g"} style={{ bottom: `${(v / top) * 100}%` }}>
                  <span>{gammaShort(v)}</span>
                </div>
              ))}
              <div className="gd-bars">
                {bars.map((b, i) => (
                  <div key={b.from} className={tip?.i === i ? "gd-col on" : "gd-col"} data-far={far(i)} onPointerEnter={(e) => setTip({ i, x: tipX(e) })}>
                    <i style={{ height: `${(b.bought / top) * 100}%`, "--i": i } as CSSProperties} />
                    {i === peak ? <span style={{ bottom: `${(b.bought / top) * 100}%` }}>{gammaShort(b.bought)}</span> : null}
                  </div>
                ))}
              </div>
              {hb && tip ? (
                <div className="tip show gd-tip" style={{ left: `${tip.x}px` }}>
                  <p className="tip-v">{gammaUsd(hb.bought)} bought</p>
                  <p className="tip-n">{hb.open ? `${hb.label} so far` : hb.label}</p>
                  <div className="tip-rows">
                    <p className="tip-r nokey">
                      <b>Spent</b>
                      <span>{gammaUsd(hb.spent)}</span>
                    </p>
                    {hb.top ? (
                      <p className="tip-r nokey">
                        <b>Most: {nameOf(hb.top[0])}</b>
                        <span>{gammaUsd(hb.top[1])}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="gd-x" aria-hidden="true">
              {bars.map((b, i) => (
                <div key={b.from} data-far={far(i)}>
                  {wide.includes(i) ? <b className="wide">{b.label.split(" to ")[0]}</b> : null}
                  {phone.includes(i) ? <b className="phone">{b.label.split(" to ")[0]}</b> : null}
                </div>
              ))}
            </div>
          </div>
          <ChartMore
            how={
              <HowTo
                items={[
                  { term: "A bar", text: "The gamma bought in that UTC day, in US dollars." },
                  { term: "Today", text: "The last bar is today so far." },
                  { term: "Most", text: "The subnet with the most gamma bought that day. One subnet can make most of a day." },
                  { term: "Two days in one bar", text: "Shown when a day's first reading is missing: the bar holds both days." },
                ]}
              />
            }
            table={
              <TableView
                caption="Gamma bought and spent by UTC day"
                columns={[{ label: "UTC day" }, { label: "Bought", numeric: true }, { label: "Spent", numeric: true }, { label: "Most bought", numeric: true }]}
                rows={[...all].reverse().map((b) => [b.open ? `${b.label} so far` : b.label, gammaUsd(b.bought), gammaUsd(b.spent), b.top ? `${nameOf(b.top[0])} ${gammaUsd(b.top[1])}` : ""])}
              />
            }
          />
        </div>
      </div>
    </section>
  );
}

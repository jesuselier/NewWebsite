"use client";

import { useState, type PointerEvent } from "react";
import { signedPct, usdPrice } from "@/lib/hub/format";
import { axisTicks } from "@/lib/hub/subnetView";
import { trendState, type TermView } from "@/lib/hub/terminal";
import { useNows } from "./live";

const STATES = { above: ["Above its band", "good"], inside: ["Inside its band", "mid"], below: ["Below its band", "risk"] } as const;
const week = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const month = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

/** TAO's weekly closes against the 20-week average and the 21-week EMA, the two lines most traders judge a trend by. */
export function TrendTile({ view }: { view: TermView }) {
  const { usd } = useNows(view);
  const [at, setAt] = useState<number | null>(null);
  const { trend } = view;
  if (!trend || usd === null) return <p className="tm-note">TAO&rsquo;s price did not load. Please try again later.</p>;
  const weeks = trend.weeks.map((w, i) => (i === trend.weeks.length - 1 ? ([w[0], usd, w[2], w[3]] as const) : w));
  const all = weeks.flatMap((w) => [w[1], w[2] ?? w[1], w[3] ?? w[1]]);
  const [lo, hi] = [Math.min(...all) * 0.96, Math.max(...all) * 1.03];
  const x = (i: number) => (i / (weeks.length - 1)) * 1000;
  const y = (v: number) => 400 - ((v - lo) / (hi - lo)) * 400;
  const line = (of: (w: (typeof weeks)[number]) => number | null) => weeks.flatMap((w, i) => (of(w) === null ? [] : [`${x(i).toFixed(1)} ${y(of(w)!).toFixed(1)}`]));
  const avg = line((w) => w[2]);
  const ema = line((w) => w[3]);
  const [word, tone] = STATES[trendState(usd, trend)];
  const sel = at === null ? null : weeks[at];
  const band = (a: number, b: number) => `${usdPrice(Math.min(a, b))} to ${usdPrice(Math.max(a, b))}`;
  const find = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.min(weeks.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (weeks.length - 1)))));
  };
  return (
    <div className="tm-trend">
      <p data-tone={tone}>
        {sel ? <><b>{usdPrice(sel[1])}</b><i>Week of {week(sel[0])}{sel[2] && sel[3] ? `, band ${band(sel[2], sel[3])}` : ""}</i></> : <><b className="tm-word">{word}</b><i>TAO {usdPrice(usd)}, band {band(trend.avg, trend.ema)}</i></>}
      </p>
      <div className="tm-plot">
        <div onPointerDown={find} onPointerMove={find} onPointerLeave={() => setAt(null)}>
          <svg viewBox="0 0 1000 400" preserveAspectRatio="none" role="img" aria-label={`TAO by the week over two years. ${word}: ${usdPrice(usd)} against a band of ${band(trend.avg, trend.ema)}.`}>
            <path className="tm-band" d={`M${avg.join("L")}L${[...ema].reverse().join("L")}Z`} />
            <path className="tm-line" d={`M${line((w) => w[1]).join("L")}`} />
            {at === null ? null : <path className="tm-cross" d={`M${x(at)} 0V400`} />}
          </svg>
          <span className="tm-dot" style={{ left: `${x(at ?? weeks.length - 1) / 10}%`, top: `${y((sel ?? weeks[weeks.length - 1])[1]) / 4}%` }} />
        </div>
        <ol aria-hidden="true">{axisTicks(lo, hi, 3).map((v) => <li key={v} style={{ top: `${y(v) / 4}%` }}>${v}</li>)}</ol>
      </div>
      <p className="tm-ends" aria-hidden="true"><span>{month(weeks[0][0])}</span><span>{month(weeks[weeks.length - 1][0])}</span></p>
      <p className="tm-key"><span>TAO</span><span>20-week average to 21-week EMA</span></p>
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const heat = (by: number | null): { background?: string } => (by === null ? {} : { background: `color-mix(in srgb, var(${by >= 0 ? "--up" : "--dn"}) ${Math.round(Math.min(0.5, 0.1 + Math.abs(by) * 0.9) * 100)}%, transparent)` });

/** What TAO gained or lost in every month since it began trading; the running month moves with the price. `tall`: months down, years across. */
export function MonthsTile({ view, tall }: { view: TermView; tall: boolean }) {
  const { usd } = useNows(view);
  const { months, from } = view;
  if (!months.length) return <p className="tm-note">TAO&rsquo;s price did not load. Please try again later.</p>;
  const last = months[0].by.findLastIndex((x) => x !== null);
  const live = (then: number | null, was: number | null) => (usd !== null && then ? usd / then - 1 : was);
  const rows = months.map((y, i) => (i ? y : { ...y, by: y.by.map((v, m) => (m === last ? live(from.month, v) : v)), all: live(from.year, y.all) }));
  const cell = (key: string, by: number | null) => <td key={key} style={heat(by)}>{by === null ? "" : signedPct(by, 0)}</td>;
  return (
    <div className="tm-scroll">
      {tall ? (
        <table className="tm-heat">
          <thead><tr><th scope="col"><span className="sr-only">Month</span></th>{rows.map((y) => <th key={y.year} scope="col">{y.year}</th>)}</tr></thead>
          <tbody>
            {MONTHS.map((m, i) => <tr key={m}><th scope="row">{m}</th>{rows.map((y) => cell(`${y.year}`, y.by[i]))}</tr>)}
            <tr><th scope="row">Year</th>{rows.map((y) => cell(`${y.year}`, y.all))}</tr>
          </tbody>
        </table>
      ) : (
        <table className="tm-heat">
          <thead><tr><th scope="col"><span className="sr-only">Year</span></th>{MONTHS.map((m) => <th key={m} scope="col">{m}</th>)}<th scope="col">Year</th></tr></thead>
          <tbody>{rows.map((y) => <tr key={y.year}><th scope="row">{y.year}</th>{y.by.map((v, m) => cell(MONTHS[m], v))}{cell("all", y.all)}</tr>)}</tbody>
        </table>
      )}
    </div>
  );
}

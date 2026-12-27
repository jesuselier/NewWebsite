"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { signedPct } from "@/lib/hub/format";
import { CANDLE_RANGES, DAY, DEFAULT_RANGE, type RangeKey, type SubCandle } from "@/lib/hub/subnetCandles";
import { amountText, axisTicks, priceText, type ChartSet, type Opens, type Unit } from "@/lib/hub/subnetView";
import HowRead from "./HowRead";
import Pick from "./Pick";
import { setUnit, useUnit } from "./unit";
import { useNow } from "./useNow";

const ET = "America/New_York";
const day = (t: number, zone: string) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: zone });
const hour = (t: number) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", timeZone: ET });

/** When a candle ran, in words: "Dec 21" for a day, "Dec 21, 3 PM to 7 PM ET" for hours. */
function when(t: number, step: number): string {
  if (step >= DAY) return day(t, "UTC");
  const end = t + step;
  const over = day(t, ET) === day(end, ET) ? "" : `${day(end, ET)}, `;
  return `${day(t, ET)}, ${hour(t)} to ${over}${hour(end)} ET`;
}

const UNITS = [
  { key: "usd", label: "$" },
  { key: "tao", label: "TAO" },
] as const;

/** The candles' share of the plot; the bars of what was traded take the rest. */
const TOP = 80;
/** A date under every so many candles: 6 hours, 2 days, a week and 3 weeks apart. */
const EVERY: Record<RangeKey, number> = { "1d": 6, "7d": 12, "30d": 14, "90d": 21 };

/**
 * One subnet's candlesticks (Jesus, Dec 26, 2026: "use actual candlesticks"): four ranges, dollars or TAO, what was
 * traded under them, and the open candle moving with the live price. Everything is placed in percent, so the server's
 * HTML is the finished chart at every width. Pointing at a candle (or sliding a finger, or the arrow keys) reads it out.
 */
export default function CandleChart({ netuid, name, usd, tao, opens, server, since, openDay }: { netuid: number; name: string; usd: ChartSet; tao: ChartSet; opens: { usd: Opens; tao: Opens }; server: { tao: number | null; taoUsd: number | null; at: number }; since: string; openDay: string | null | undefined }) {
  const hasUsd = CANDLE_RANGES.some((r) => usd[r.key]);
  const unit: Unit = useUnit(hasUsd);
  const set = unit === "usd" ? usd : tao;
  const longest = useMemo(() => {
    const ok = CANDLE_RANGES.filter((r) => tao[r.key]).map((r) => r.key);
    return ok.includes(DEFAULT_RANGE) ? DEFAULT_RANGE : (ok.at(-1) ?? DEFAULT_RANGE);
  }, [tao]);
  const [range, setRange] = useState<RangeKey>(longest);
  const [at, setAt] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const now = useNow(netuid, server);
  const spec = CANDLE_RANGES.find((r) => r.key === range)!;
  const price = unit === "usd" ? now.usd : now.tao;

  const candles = useMemo(() => {
    const c = set[range];
    if (!c || price === null) return c;
    // the open candle follows the price at the top of the page; a new one starts where the last ended
    const t = Math.floor(now.at / spec.step) * spec.step;
    const last = c[c.length - 1];
    if (t < last[0]) return c;
    const next: SubCandle = t === last[0] ? [t, last[1], Math.max(last[2], price), Math.min(last[3], price), price, last[5]] : [t, last[4], Math.max(last[4], price), Math.min(last[4], price), price, null];
    return t === last[0] ? [...c.slice(0, -1), next] : t - last[0] === spec.step ? [...c, next] : c;
  }, [set, range, price, now.at, spec.step]);

  // only the ranges it has a chart for; the others would be the same few candles, or none
  const ranges = CANDLE_RANGES.filter((r) => tao[r.key]);
  if (!ranges.length) {
    return (
      <div className="cc cc-empty">
        {openDay === null ? (
          <>
            <p>Trading in {name} has not opened yet.</p>
            <p>It joined Bittensor on {since}. Its price and chart show here once people can buy it.</p>
          </>
        ) : (
          <>
            <p>{name} is too new for a chart.</p>
            <p>Trading opened on {openDay ?? since}, and a candlestick chart needs a few more hours of prices.</p>
          </>
        )}
      </div>
    );
  }

  const pick = (key: RangeKey) => {
    setRange(key);
    setAt(null);
  };
  const c = candles ?? [];
  const n = c.length ? Math.round((c[c.length - 1][0] - c[0][0]) / spec.step) + 1 : 0;
  const slot = (t: number) => Math.round((t - c[0][0]) / spec.step);
  const x = (i: number) => ((i + 0.5) / n) * 100;
  let hi = -Infinity;
  let lo = Infinity;
  let vmax = 0;
  for (const k of c) {
    hi = Math.max(hi, k[2]);
    lo = Math.min(lo, k[3]);
    vmax = Math.max(vmax, k[5] ?? 0);
  }
  const pad = (hi - lo) * 0.07 || hi * 0.02;
  const y = (v: number) => TOP - ((v - (lo - pad)) / (hi - lo + 2 * pad)) * TOP;
  const w = (n < 32 ? 46 : 64) / n;
  const ticks = c.length ? axisTicks(lo - pad * 0.3, hi + pad * 0.3, 4) : [];
  const xs: { i: number; text: string }[] = [];
  for (let i = n - 1 - Math.ceil(n / 24); i >= n / 30; i -= EVERY[range]) {
    const t = c[0][0] + i * spec.step;
    xs.push({ i, text: range === "1d" ? hour(t) : day(t, spec.step >= DAY ? "UTC" : ET) });
  }
  const sel = at !== null && c[at] ? c[at] : null;
  const last = c.at(-1);
  const first = c[0];
  const change = first && last ? last[4] / (opens[unit][range] ?? first[1]) - 1 : null;
  const dir = (v: number) => (v >= 0 ? "up" : "dn");
  const p = (v: number) => priceText(v, unit, true);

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
        {hasUsd ? <Pick label="Prices in" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </div>
      {c.length ? (
        <>
          <dl className="cc-read" data-on={sel ? "" : undefined} aria-live="off">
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
                <div className="cc-tr"><dt>Traded</dt><dd>{sel[5] === null ? "Not known" : amountText(sel[5], unit)}</dd></div>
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
          </dl>
          <div className="cc-box">
            <div
              ref={plot}
              className="cc-plot"
              tabIndex={0}
              role="img"
              aria-label={`${name} price, ${spec.words}, one candle for every ${spec.each}: ${signedPct(change)}, highest ${priceText(hi, unit)}, lowest ${priceText(lo, unit)}, now ${last ? priceText(last[4], unit) : ""}. Use the arrow keys to read a candle.`}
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
                <g key={`${range}${unit}`} className="cc-in">
                  {c.map((k, j) => {
                    const i = slot(k[0]);
                    const up = k[4] >= k[1];
                    const top = y(Math.max(k[1], k[4]));
                    // a body with no height is not drawn at all
                    const tall = Math.max(0.1, Math.abs(y(k[1]) - y(k[4])));
                    const v = k[5] === null || !vmax ? 0 : (k[5] / vmax) * 15;
                    return (
                      <g key={k[0]} className={`${up ? "up" : "dn"}${sel && at !== j ? " off" : ""}`}>
                        <line className="cc-w" x1={`${x(i)}%`} x2={`${x(i)}%`} y1={`${y(k[2])}%`} y2={`${y(k[3])}%`} />
                        <rect className="cc-b" x={`${x(i) - w / 2}%`} width={`${w}%`} y={`${top}%`} height={`${tall}%`} />
                        <rect className="cc-v" x={`${x(i) - w / 2}%`} width={`${w}%`} y={`${100 - v}%`} height={`${v}%`} />
                      </g>
                    );
                  })}
                </g>
                {last ? <line className={`cc-line ${dir(last[4] - last[1])}`} x1="0" x2="100%" y1={`${y(last[4])}%`} y2={`${y(last[4])}%`} /> : null}
                {sel ? <line className="cc-cross" x1={`${x(slot(sel[0]))}%`} x2={`${x(slot(sel[0]))}%`} y1="0" y2="100%" /> : null}
              </svg>
              {last ? <span className={`cc-glow ${dir(last[4] - last[1])}`} style={{ left: `${x(slot(last[0]))}%`, top: `${y(last[4])}%` }} /> : null}
            </div>
            <div className="cc-y" aria-hidden="true">
              {ticks.map((t) => (last && Math.abs(y(t) - y(last[4])) < 5 ? null : <span key={t} style={{ top: `${y(t)}%` }}>{p(t)}</span>))}
              {last ? <b className={dir(last[4] - last[1])} style={{ top: `${y(last[4])}%` }}>{p(last[4])}</b> : null}
            </div>
            <div className="cc-x" aria-hidden="true">
              {xs.map((k) => (
                <span key={k.i} style={{ left: `${x(k.i)}%` }}>{k.text}</span>
              ))}
            </div>
          </div>
        </>
      ) : null}
      {openDay ? <p className="cc-young">Trading in {name} opened on {openDay}, so there is no longer chart yet.</p> : null}
      <HowRead />
    </div>
  );
}

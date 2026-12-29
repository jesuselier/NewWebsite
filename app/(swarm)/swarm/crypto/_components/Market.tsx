"use client";

import { useMemo, useState } from "react";
import { COIN_RANGES, foldBars, LETTER_MOOD, litOf, MOODS, SIGNS, signTone, type CoinsView } from "@/lib/hub/coins";
import type { Geo } from "@/lib/hub/chartTools";
import { usdPrice } from "@/lib/hub/format";
import { DAY, withLive } from "@/lib/hub/subnetCandles";
import { amountText } from "@/lib/hub/subnetView";
import CandleView from "../../subnets/_components/CandleView";
import Term from "../../subnets/_components/Term";
import { useCoinPrice } from "./bits";

const RANGES = COIN_RANGES.filter((r) => r.key === "30d" || r.key === "90d" || r.key === "1y").map((r) => (r.key === "30d" ? { ...r, step: DAY, each: "1 day", every: 7 } : r));
type Range = (typeof RANGES)[number]["key"];
const long = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const STATE = { 1: "On", 0.5: "Half on", 0: "Off" } as const;

/** Risk on, mixed or risk off: the word, the six signs behind it, and Bitcoin's candles over what each day was. */
export default function Market({ view }: { view: CoinsView }) {
  const mood = MOODS[view.mood];
  const lit = Math.round(litOf(view.signs) * 2) / 2;
  return (
    <div className="cy-mkt">
      <section className="wh-card cy-mood" data-tone={mood.tone} aria-label="The market now">
        <h2>{mood.word}</h2>
        <p>{view.since ? `Since ${long(view.since)}` : "For over a year"}</p>
        <span className="cy-seg" role="img" aria-label={`${lit} of 6 signs on`}>
          {[1, 2, 3, 4, 5, 6].map((i) => <i key={i} data-on={lit >= i ? "" : lit >= i - 0.5 ? "half" : undefined} />)}
        </span>
        <p className="cy-ends" aria-hidden="true"><span>{MOODS.off.word}</span><span>{MOODS.on.word}</span></p>
        <ul className="cy-signs">
          {SIGNS.map((s, i) => {
            const x = view.signs[i];
            return (
              <li key={s.key} data-tone={x ? signTone(x.got) : undefined}>
                <span><Term label={s.label}>{s.rule}</Term></span>
                <b>{x?.w ?? "Not known"}</b>
                {x ? <i className="cy-dot" data-got={x.got} role="img" aria-label={STATE[x.got]} /> : <i />}
              </li>
            );
          })}
        </ul>
      </section>
      <Bitcoin view={view} />
    </div>
  );
}

function Bitcoin({ view }: { view: CoinsView }) {
  const [range, setRange] = useState<Range>("90d");
  const price = useCoinPrice(view.at);
  const btc = view.rows.find((r) => r.s === "BTC")!;
  const now = price(btc);
  const spec = RANGES.find((r) => r.key === range)!;
  const candles = useMemo(() => withLive(foldBars(view.btc, spec.step, view.at - spec.span), spec.step, view.at, now), [view, spec, now]);
  const open = range === "30d" ? btc.was[2] : null;
  // one part for every stretch of days that were the same
  const runs = useMemo(() => {
    const first = Math.floor(view.at / DAY) - view.moods.length + 1;
    const out: { from: number; to: number; m: string }[] = [];
    [...view.moods].forEach((m, i) => {
      const last = out[out.length - 1];
      if (last?.m === m) last.to = (first + i + 1) * DAY;
      else out.push({ from: (first + i) * DAY, to: (first + i + 1) * DAY, m });
    });
    return out;
  }, [view.moods, view.at]);
  const tools = useMemo(() => ({
    over: () => null,
    under: (g: Geo) => (
      <svg className="cy-strip" width="100%" height="8" aria-hidden="true">
        {runs.map((r) => {
          const [a, b] = [Math.max(0, g.x(r.from)), Math.min(100, g.x(r.to))];
          return b > a ? <rect key={r.from} data-tone={MOODS[LETTER_MOOD[r.m]].tone} x={`${a}%`} width={`${b - a}%`} y="0" height="8" /> : null;
        })}
      </svg>
    ),
    panes: 0,
    bar: null,
    key: () => null,
  }), [runs]);
  return (
    <section className="wh-card cy-btc" aria-labelledby="cy-btc">
      <h2 id="cy-btc">Bitcoin</h2>
      <CandleView name="Bitcoin" ranges={RANGES} range={range} onRange={setRange} candles={candles} open={open} p={usdPrice} full={usdPrice} amount={(v) => amountText(v, "usd")} tools={tools}>
        <ul className="mt-key" aria-label="What the strip under the candles means">
          {(["on", "mixed", "off"] as const).map((m) => <li key={m} data-tone={MOODS[m].tone}>{MOODS[m].word}</li>)}
        </ul>
      </CandleView>
    </section>
  );
}

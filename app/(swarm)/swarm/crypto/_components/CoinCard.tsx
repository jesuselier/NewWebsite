"use client";

import { useEffect, useMemo, useState } from "react";
import { CHECKS, COIN_PARTS, COIN_RANGES, litChecks, momTone, momWord, type CoinChart, type CoinRange, type CoinRow } from "@/lib/hub/coins";
import { AGAINST, MEASURES } from "@/lib/hub/coinRules";
import { ask, coinUrl } from "@/lib/hub/deskAsk";
import { compactUsd, signedPct, usdPrice } from "@/lib/hub/format";
import { VERDICTS } from "@/lib/hub/holdScore";
import { withLive } from "@/lib/hub/subnetCandles";
import { amountText } from "@/lib/hub/subnetView";
import CandleView from "../../subnets/_components/CandleView";
import { Meter } from "../../subnets/_components/Mark";
import { Ring } from "../../subnets/_components/Score";
import Term from "../../subnets/_components/Term";
import { CoinLogo, Move, useCoinPrice } from "./bits";

const KEEP_MS = 30 * 60_000;
/** Not every range was at hand: the rest is asked for soon. */
const PART_MS = 50_000;
const got = new Map<string, { at: number; read: Promise<CoinChart> }>();
/** A coin's candles, asked once in half an hour. */
function chartOf(s: string): Promise<CoinChart> {
  const was = got.get(s);
  if (was && Date.now() - was.at < KEEP_MS) return was.read;
  const read = ask(coinUrl(s)).then((r) => (r.ok ? (r.json() as Promise<CoinChart>) : Promise.reject(new Error(String(r.status)))));
  got.set(s, { at: Date.now(), read });
  read.then((c) => c.part && got.set(s, { at: Date.now() - KEEP_MS + PART_MS, read }), () => got.delete(s));
  return read;
}

/** One coin: its price, its candles, the six checks of its momentum, the parts of its score and what it does against
 * inflation. */
export default function CoinCard({ row, at }: { row: CoinRow; at: number }) {
  const now = useCoinPrice(at)(row);
  const on = litChecks(row);
  const does = AGAINST[row.s];
  return (
    <>
      <header className="mw-top"><div className="cy-top"><CoinLogo coin={row} size={48} /><h2>{row.name}</h2><span>{row.s}</span></div></header>
      <p className="wh-px"><strong>{usdPrice(now)}</strong><span><Move now={now} was={row.was[0]} /> 24 hours</span></p>
      <dl className="wh-nums cy-nums">
        <div><dt>Market cap</dt><dd>{row.out === null ? <i className="wh-flat">Not known</i> : compactUsd(row.out * now)}</dd></div>
        <div><dt>7 days</dt><dd><Move now={now} was={row.was[1]} /></dd></div>
        <div><dt>30 days</dt><dd><Move now={now} was={row.was[2]} /></dd></div>
      </dl>
      <Candles row={row} now={now} at={at} />
      {on === null || !row.mom ? null : (
        <section className="cy-part" aria-label="Momentum">
          <h3>Momentum</h3>
          <p className="cy-says" data-tone={momTone(on)}><strong>{momWord(on)}</strong> {on} of 6 checks{row.before === null || row.before === on ? null : <span>, {row.before} a week ago</span>}</p>
          <ul className="cy-checks">
            {CHECKS.map((c, i) => (
              <li key={c.key} data-tone={row.mom![i] > 0 ? "good" : "risk"}>
                <Tick yes={row.mom![i] > 0} />
                <span>{c.label}</span>
                <b className={row.mom![i] > 0 ? "up" : "dn"}>{signedPct(row.mom![i], 1)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      {row.score ? (
        <section className="cy-part" aria-label="Trade or Hold">
          <h3>Trade or Hold</h3>
          <div className="cy-score"><Ring score={row.score.score} verdict={row.score.verdict} /><strong>{VERDICTS[row.score.verdict]}</strong></div>
          <ul className="cy-parts">
            {COIN_PARTS.map((p, i) => {
              const x = row.score!.parts[i];
              return <li key={p.key}><span><Term label={p.label}>{p.rule}</Term></span><b>{x.w}</b><Meter tone={x.tone} level={x.level} /></li>;
            })}
          </ul>
        </section>
      ) : null}
      {does ? (
        <section className="cy-part" aria-label="Against inflation">
          <h3>Against inflation</h3>
          <ul className="cy-does">
            {MEASURES.map((m) => {
              const x = does[m.key];
              return (
                <li key={m.key} data-tone={x?.on ? "good" : undefined}>
                  <Tick yes={!!x?.on} />
                  <span><Term label={m.label}>{m.rule}</Term></span>
                  <b>{x?.w ?? "No"}</b>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function Tick({ yes }: { yes: boolean }) {
  return (
    <svg className="cy-tick" viewBox="0 0 20 20" width="20" height="20" role="img" aria-label={yes ? "Yes" : "No"}>
      <circle cx="10" cy="10" r="10" />
      <path d={yes ? "M5.8 10.4 8.8 13.3 14.3 7" : "M6.8 6.8l6.4 6.4m0-6.4-6.4 6.4"} />
    </svg>
  );
}

function Candles({ row, now, at }: { row: CoinRow; now: number; at: number }) {
  const [data, setData] = useState<CoinChart | "wait" | "failed">("wait");
  const [pick, setPick] = useState<CoinRange>("90d");
  useEffect(() => {
    let on = true;
    const read = () => chartOf(row.s).then((d) => on && setData(d), () => on && setData((was) => (typeof was === "object" ? was : "failed")));
    void read();
    const t = setInterval(() => document.visibilityState === "visible" && read(), 60_000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [row.s]);
  const ranges = useMemo(() => (typeof data === "object" ? COIN_RANGES.filter((r) => data[r.key].length) : []), [data]);
  const range = ranges.some((r) => r.key === pick) ? pick : (ranges[0]?.key ?? pick);
  const spec = ranges.find((r) => r.key === range);
  const candles = useMemo(() => (typeof data === "object" && spec ? withLive(data[range], spec.step, at, now) : null), [data, spec, range, at, now]);
  if (!candles) return <p className="wh-none">{data === "failed" ? "The prices didn\u2019t load. They are asked for again in a minute." : "Reading the prices"}</p>;
  const open = range === "7d" ? row.was[1] : range === "30d" ? row.was[2] : null;
  return <div className="wh-cc"><CandleView name={row.name} ranges={ranges} range={range} onRange={setPick} candles={candles} open={open} p={usdPrice} full={usdPrice} amount={(v) => amountText(v, "usd")} /></div>;
}

"use client";

import { useMemo, useState } from "react";
import { priceText } from "@/lib/hub/subnetView";
import { changeOf } from "@/lib/hub/terminal";
import { mergeTrend, moveAge, stepTrend, type TrendMove } from "@/lib/hub/trending";
import { ageOf, byTime, justIn, type TrendPage, type TrendRow } from "@/lib/hub/trendPage";
import Window from "../../_member/Window";
import { useNow } from "../../hub/_components/clock";
import { useLiveChain } from "../../hub/_components/liveData";
import Logo from "../../subnets/_components/Logo";
import Pick from "../../subnets/_components/Pick";
import Shape from "../../subnets/_components/Shape";
import { setUnit } from "../../subnets/_components/unit";
import { usePrices } from "../../whales/_components/bits";
import { SubnetCard, warmNet, type NetView } from "../../whales/_components/SubnetCard";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
type Side = "hot" | "new";

/** Every subnet's change over the past hour in TAO, up to the newest price. */
function useHour(page: TrendPage): { t: number; hour: Map<number, number> } {
  const chain = useLiveChain();
  return useMemo(() => {
    const now = chain && chain.t > page.at ? chain : null;
    const t = now?.t ?? page.at;
    const hour = new Map<number, number>();
    for (const r of page.rows) {
      const px = r.px === null ? null : (now?.prices.get(r.n) ?? r.px);
      const ch = changeOf(r, "h1", { px, usd: null, unit: "tao", at: t }, page);
      if (ch !== null) hour.set(r.n, ch);
    }
    return { t, hour };
  }, [chain, page]);
}

type Seen = { page: TrendPage; t: number; moves: TrendMove[] };
/** The page's moves and those that began since, by the one rule (stepTrend); each price counts once. */
function useMoves(page: TrendPage, t: number, hour: Map<number, number>): TrendMove[] {
  const [seen, setSeen] = useState<Seen>({ page, t: page.readAt, moves: page.moves });
  let cur = seen;
  if (cur.page !== page) cur = { page, t: Math.max(cur.t, page.readAt), moves: mergeTrend(page.moves, page.readAt, cur.moves) };
  if (t > cur.t) cur = { ...cur, t, moves: stepTrend(cur.moves, hour, t, cur.t) };
  if (cur !== seen) setSeen(cur);
  return cur.moves;
}

/** Trending and the newest subnets, side by side; one at a time on a phone. A tap opens the quick look. */
export default function TrendBoard({ page, base }: { page: TrendPage; base: string }) {
  const [side, setSide] = useState<Side>("hot");
  const [look, setLook] = useState<number | null>(null);
  const { t, hour } = useHour(page);
  const moves = useMoves(page, t, hour);
  const clock = useNow() ?? t;
  const view = useMemo((): NetView => ({
    at: page.at,
    taoUsd: page.taoUsd,
    price: Object.fromEntries(page.rows.flatMap((r) => (r.px === null ? [] : [[r.n, r.px]]))),
    nets: Object.fromEntries(page.rows.map((r) => [r.n, { name: r.name, slug: r.slug, logo: r.logo }])),
    whales: [],
    movers: [],
    who: {},
  }), [page]);
  const { price, usd, unit, amount } = usePrices(view);
  const chain = useLiveChain();
  const by = useMemo(() => new Map(page.rows.map((r) => [r.n, r])), [page]);
  const { now, before } = byTime(moves.filter((m) => by.has(m.netuid)), (n) => hour.get(n) ?? null);
  const just = chain && chain.t > page.at ? justIn(chain.prices.keys(), page) : [];
  const at = (n: number) => priceText(unit === "usd" ? price(n) * usd! : price(n), unit);
  const row = (r: TrendRow, when: string, ch: number | null, key: string, isNew = false) => (
    <li key={key} data-new={isNew || undefined}>
      <Line r={r} when={when} ch={ch} px={at(r.n)} cap={r.cap === null ? null : amount(r.px ? (r.cap * price(r.n)) / r.px : r.cap)} vol={r.vol === null ? null : amount(r.vol)} base={base} onLook={setLook} />
    </li>
  );
  const move = ({ m, ch }: { m: TrendMove; ch: number }) => row(by.get(m.netuid)!, moveAge(m.at, clock, m.from), ch, `${m.netuid}:${m.at}`, m.at > page.readAt && m.from === undefined);
  return (
    <>
      <div className="wh-picks">
        <div className="tr-side"><Pick label="What to show" value={side} options={[{ key: "hot", label: "Trending" }, { key: "new", label: "New subnets" }]} onPick={setSide} /></div>
        {page.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </div>
      <div className="tr-two" data-side={side}>
        <section className="wh-card tr-hot" aria-labelledby="tr-h">
          <div className="tr-head"><h2 id="tr-h">Over 5% in an hour</h2><i>1 hour</i></div>
          {now.length ? <ul className="tr-list">{now.map(move)}</ul> : <p className="wh-none">Nothing is moving that fast right now.</p>}
          {before.length ? <><div className="tr-head"><h3>Earlier today</h3><i>Biggest move</i></div><ul className="tr-list">{before.map(move)}</ul></> : null}
        </section>
        <section className="wh-card tr-new" aria-labelledby="tr-n">
          <div className="tr-head"><h2 id="tr-n">New subnets</h2><i>24 hours</i></div>
          <ul className="tr-list">
            {just.map((n) => <li key={n} data-new=""><div className="tr-row tr-shut"><Logo netuid={n} name={`Subnet ${n}`} logo={null} size={44} /><span className="tr-who"><b>Subnet {n}</b><i>Just registered</i></span></div></li>)}
            {page.fresh.map((f) => {
              const r = by.get(f.n)!;
              const was = r.was.tao[0] ?? f.from;
              return row(r, ageOf(f.at, clock), was && r.px ? price(f.n) / was - 1 : null, String(f.n));
            })}
          </ul>
        </section>
      </div>
      <Window open={look !== null} label="Subnet" at={String(look)} onClose={() => setLook(null)}>
        {look === null ? null : <SubnetCard key={look} n={look} row={by.get(look)} view={view} base={base} onWhale={() => undefined} />}
      </Window>
    </>
  );
}

function Line({ r, when, ch, px, cap, vol, base, onLook }: { r: TrendRow; when: string; ch: number | null; px: string; cap: string | null; vol: string | null; base: string; onLook: (n: number) => void }) {
  const who = <><Logo netuid={r.n} name={r.name} logo={r.logo} size={44} /><span className="tr-who"><b>{r.name}</b><i>{when}</i></span></>;
  // nobody can trade it yet: there is no price to look at, only its page
  if (r.px === null) return <a className="tr-row tr-shut" href={`${base}/${r.slug}`}>{who}<span className="tr-ch"><i>Not trading yet</i></span></a>;
  return (
    <button type="button" className="tr-row" onPointerDown={() => warmNet(r.n)} onClick={() => onLook(r.n)}>
      {who}
      <span className="tr-sh"><Shape shape={r.day} label={`${r.name}, the past 24 hours`} /></span>
      <span className="tr-ch">{ch === null ? <strong>New</strong> : <strong className={ch >= 0 ? "up" : "dn"}>{ch >= 0 ? "+" : "-"}{Math.abs(ch * 100).toFixed(1)}%</strong>}<i>{px}</i></span>
      <span className="tr-in">
        {cap === null ? null : <span><i className="pk-l">Market cap</i><i className="pk-s">Cap</i> <b>{cap}</b></span>}
        {vol === null ? null : <span><i className="pk-l">Volume</i><i className="pk-s">Vol</i> <b>{vol}</b></span>}
        {r.score !== null && r.verdict ? <span>Score <b className="so-chip" data-v={r.verdict}>{r.score}</b></span> : null}
      </span>
    </button>
  );
}

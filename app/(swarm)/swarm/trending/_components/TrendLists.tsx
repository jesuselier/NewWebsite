"use client";

import { useMemo } from "react";
import { BUSY, lowVolume, timesText } from "@/lib/hub/marketDay";
import { priceText } from "@/lib/hub/subnetView";
import { moveAge, type TrendMove } from "@/lib/hub/trending";
import { ageOf, byTime, justIn, type TrendPage, type TrendRow } from "@/lib/hub/trendPage";
import { useNow } from "../../hub/_components/clock";
import { useLiveChain } from "../../hub/_components/liveData";
import Logo from "../../subnets/_components/Logo";
import { Under } from "../../subnets/_components/Named";
import { ScoreChip } from "../../subnets/_components/Score";
import Shape from "../../subnets/_components/Shape";
import { usePrices } from "../../whales/_components/bits";
import { warmNet } from "../../whales/_components/SubnetCard";
import { useTrend } from "./useTrend";

// The two lists of joinswarm.ai/trending, which the Terminal's tiles show too.
type Props = { page: TrendPage; base: string; onLook: (n: number) => void };

export const pagePrices = (page: TrendPage) => ({ at: page.at, taoUsd: page.taoUsd, price: Object.fromEntries(page.rows.flatMap((r) => (r.px === null ? [] : [[r.n, r.px]]))) as Record<number, number> });

/** One subnet's line at the prices now. */
function useLine({ page, base, onLook }: Props) {
  const { price, usd, unit, amount } = usePrices(useMemo(() => pagePrices(page), [page]));
  const at = (n: number) => priceText(unit === "usd" ? price(n) * usd! : price(n), unit);
  return {
    price,
    usd,
    line: (r: TrendRow, when: string, ch: number | null, key: string, isNew = false) => (
      <li key={key} data-new={isNew || undefined}>
        <Line r={r} when={when} ch={ch} px={at(r.n)} cap={r.cap === null ? null : amount(r.px ? (r.cap * price(r.n)) / r.px : r.cap)} vol={r.vol === null ? null : amount(r.vol)} low={lowVolume(r.vol, usd)} base={base} onLook={onLook} />
      </li>
    ),
  };
}

/** What moves over 5% in an hour now, and what did earlier in the day. `keep`: a tile's own filter. */
export function HotList({ keep, ...props }: Props & { keep?: (r: TrendRow, live: { px: number | null; usd: number | null }) => boolean }) {
  const { page } = props;
  const { t, hour, moves } = useTrend(page);
  const clock = useNow() ?? t;
  const { price, usd, line } = useLine(props);
  const by = useMemo(() => new Map(page.rows.map((r) => [r.n, r])), [page]);
  const seen = moves.filter((m) => {
    const r = by.get(m.netuid);
    return r && (!keep || keep(r, { px: r.px === null ? null : price(r.n), usd }));
  });
  const { now, before } = byTime(seen, (n) => hour.get(n) ?? null);
  const move = ({ m, ch }: { m: TrendMove; ch: number }) => line(by.get(m.netuid)!, moveAge(m.at, clock, m.from), ch, `${m.netuid}:${m.at}`, m.at > page.readAt && m.from === undefined);
  return (
    <>
      {now.length ? <ul className="tr-list">{now.map(move)}</ul> : <p className="wh-none">Nothing is moving that fast right now.</p>}
      {before.length ? <><div className="tr-head"><h3>Earlier today</h3><i>Biggest move</i></div><ul className="tr-list">{before.map(move)}</ul></> : null}
    </>
  );
}

/** The newest subnets, the last registered on top; one registered since the page was made first of all. */
export function NewList(props: Props) {
  const { page } = props;
  const { price, line } = useLine(props);
  const chain = useLiveChain();
  const clock = useNow() ?? page.at;
  const just = chain && chain.t > page.at ? justIn(chain.prices.keys(), page) : [];
  return (
    <ul className="tr-list">
      {just.map((n) => <li key={n} data-new=""><div className="tr-row tr-shut"><Logo netuid={n} name={`Subnet ${n}`} logo={null} size={44} /><span className="tr-who"><b>Subnet {n}</b><i>Just registered</i></span></div></li>)}
      {page.fresh.map((f) => {
        const r = page.rows.find((x) => x.n === f.n)!;
        const was = r.was.tao[0] ?? f.from;
        return line(r, ageOf(f.at, clock), was && r.px ? price(f.n) / was - 1 : null, String(f.n));
      })}
    </ul>
  );
}

function Line({ r, when, ch, px, cap, vol, low, base, onLook }: { r: TrendRow; when: string; ch: number | null; px: string; cap: string | null; vol: string | null; /** Hardly anybody traded it: the move is a few trades. */ low: boolean | null; base: string; onLook: (n: number) => void }) {
  const who = <><Logo netuid={r.n} name={r.name} logo={r.logo} size={44} /><span className="tr-who"><b>{r.name}</b><Under tag={r.tag}>{when}</Under></span></>;
  // nobody can trade it yet: there is no price to look at, only its page
  if (r.px === null) return <a className="tr-row tr-shut" href={`${base}/${r.slug}`}>{who}<span className="tr-ch"><i>Not trading yet</i></span></a>;
  return (
    <button type="button" className="tr-row" onPointerDown={() => warmNet(r.n)} onClick={() => onLook(r.n)}>
      {who}
      <span className="tr-sh"><Shape shape={r.day} label={`${r.name}, the past 24 hours`} /></span>
      <span className="tr-ch">{ch === null ? <strong>New</strong> : <strong className={ch >= 0 ? "up" : "dn"}>{ch >= 0 ? "+" : "-"}{Math.abs(ch * 100).toFixed(1)}%</strong>}<i>{px}</i></span>
      <span className="tr-in">
        {cap === null ? null : <span><i className="pk-l">Market cap</i><i className="pk-s">Cap</i> <b>{cap}</b></span>}
        {vol === null ? null : <span data-low={low || undefined}><i className="pk-l">{low ? "Low volume" : "Volume"}</i><i className="pk-s">{low ? "Low vol" : "Vol"}</i> <b>{vol}</b>{!low && r.busy !== null && r.busy >= BUSY ? <em>{timesText(r.busy)} normal</em> : null}</span>}
        {r.score !== null && r.verdict ? <span className="tr-so">{r.why ? null : <i className="tr-l" aria-hidden="true">Score</i>}<ScoreChip score={r.score} verdict={r.verdict} why={r.why} /></span> : null}
      </span>
    </button>
  );
}

"use client";

import { useMemo } from "react";
import { moveTone, signedPct } from "@/lib/hub/format";
import { THIN } from "@/lib/hub/holdScore";
import { BUSY, lowVolume, timesText } from "@/lib/hub/marketDay";
import { priceText } from "@/lib/hub/subnetView";
import { moveAge } from "@/lib/hub/trending";
import { ageOf, justIn, moving, trendLists, type TrendPage, type TrendRow } from "@/lib/hub/trendPage";
import { useNow } from "../../hub/_components/clock";
import { useLiveChain } from "../../hub/_components/liveData";
import Logo from "../../subnets/_components/Logo";
import { Under } from "../../subnets/_components/Named";
import { ScoreChip } from "../../subnets/_components/Score";
import Shape from "../../subnets/_components/Shape";
import { Amount, usePrices } from "../../whales/_components/bits";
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
    unit,
    line: (r: TrendRow, when: string, ch: number | null, key: string, isNew = false, day = r.day) => (
      <li key={key} data-new={isNew || undefined}>
        <Line r={r} day={day} when={when} ch={ch} px={at(r.n)} cap={r.cap === null ? null : amount(r.px ? (r.cap * price(r.n)) / r.px : r.cap)} vol={r.vol === null ? null : amount(r.vol)} low={lowVolume(r.vol, usd)} base={base} onLook={onLook} />
      </li>
    ),
  };
}

/** The day's moves over 5% in an hour, the newest on top; those of the thin markets under them. `keep`: a tile's own filter. */
export function HotList({ keep, ...props }: Props & { keep?: (r: TrendRow, live: { px: number | null; usd: number | null }) => boolean }) {
  const { page } = props;
  const { t, hour, moves } = useTrend(page);
  const clock = useNow() ?? t;
  const { price, usd, line } = useLine(props);
  const by = useMemo(() => new Map(page.rows.map((r) => [r.n, r])), [page]);
  const { traded, thin } = trendLists(page, keep ? moves.filter((m) => {
    const r = by.get(m.netuid);
    return r && keep(r, { px: r.px === null ? null : price(r.n), usd });
  }) : moves);
  if (!traded.length && !thin.length) return <p className="wh-none">Nothing trending today.</p>;
  // the words over the thin ones say it once, not on every row
  const named = (r: TrendRow) => (r.why === THIN ? { ...r, why: undefined } : r);
  const lines = (list: typeof moves) => moving(list, (n) => hour.get(n) ?? null).map(({ m, ch }) => line(named(by.get(m.netuid)!), moveAge(m.at, clock, m.from), ch, `${m.netuid}:${m.at}`, m.at > page.readAt && m.from === undefined));
  return (
    <ul className="tr-list">
      {lines(traded)}
      {thin.length ? <li className="tr-part">Thin markets</li> : null}
      {lines(thin)}
    </ul>
  );
}

/** The newest subnets, the last registered on top; one registered since the page was made first of all. */
export function NewList(props: Props) {
  const { page } = props;
  const { price, usd, unit, line } = useLine(props);
  // in the page's own money, as the price under it (Jan 1, 2027: it was always TAO's, and a subnet up 3% in dollars said 1%)
  const tao = unit === "usd" ? null : 1;
  const chain = useLiveChain();
  const clock = useNow() ?? page.at;
  const just = chain && chain.t > page.at ? justIn(chain.prices.keys(), page) : [];
  return (
    <ul className="tr-list">
      {just.map((n) => <li key={n} data-new=""><div className="tr-row tr-shut"><Logo netuid={n} name={`Subnet ${n}`} logo={null} size={44} /><span className="tr-who"><b>Subnet {n}</b><i>Just registered</i></span></div></li>)}
      {page.fresh.map((f) => {
        const r = page.rows.find((x) => x.n === f.n)!;
        const was = tao ? (r.was.tao[0] ?? f.from) : (r.was.usd[0] ?? f.usd);
        return line(r, ageOf(f.at, clock), was && r.px ? (price(f.n) * (tao ?? usd!)) / was - 1 : null, String(f.n), false, tao ? r.day : r.dayUsd);
      })}
    </ul>
  );
}

function Line({ r, day, when, ch, px, cap, vol, low, base, onLook }: { r: TrendRow; /** Its past 24 hours, in the money of its change. */ day: string; when: string; ch: number | null; px: string; cap: string | null; vol: string | null; /** Hardly anybody traded it: the move is a few trades. */ low: boolean | null; base: string; onLook: (n: number) => void }) {
  const who = <><Logo netuid={r.n} name={r.name} logo={r.logo} size={44} /><span className="tr-who"><b>{r.name}</b><Under tag={r.tag}>{when}</Under></span></>;
  // nobody can trade it yet: there is no price to look at, only its page
  if (r.px === null) return <a className="tr-row tr-shut" href={`${base}/${r.slug}`}>{who}<span className="tr-ch"><i>Not trading yet</i></span></a>;
  return (
    <button type="button" className="tr-row" data-peek={r.n} onPointerDown={() => warmNet(r.n)} onClick={() => onLook(r.n)}>
      {who}
      <span className="tr-sh"><Shape shape={day} label={`${r.name}, the past 24 hours`} /></span>
      <span className="tr-ch">{ch === null ? <strong>New</strong> : <strong className={moveTone(ch, 1)}>{signedPct(ch, 1)}</strong>}<i><Amount says={px} /></i></span>
      <span className="tr-in">
        {cap === null ? null : <span><i className="pk-l">Market cap</i><i className="pk-s">Cap</i> <b><Amount says={cap} /></b></span>}
        {vol === null ? null : <span data-low={low || undefined}><i className="pk-l">{low ? "Low volume" : "Volume"}</i><i className="pk-s">{low ? "Low vol" : "Vol"}</i> <b><Amount says={vol} /></b>{!low && r.busy !== null && r.busy >= BUSY ? <em>{timesText(r.busy)} normal</em> : null}</span>}
        {r.score !== null && r.verdict ? <span className="tr-so">{r.why ? null : <i className="tr-l" aria-hidden="true">Score</i>}<ScoreChip score={r.score} verdict={r.verdict} why={r.why} /></span> : null}
      </span>
    </button>
  );
}

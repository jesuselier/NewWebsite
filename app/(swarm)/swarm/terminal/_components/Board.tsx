"use client";

import { num } from "@/lib/hub/format";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { amountText, priceText } from "@/lib/hub/subnetView";
import { BOARDS, changeOf, noChange, type Board as Side, type TermRow, type TileState } from "@/lib/hub/terminal";
import { moveAge } from "@/lib/hub/trending";
import { moving, trendLists, type TrendPage } from "@/lib/hub/trendPage";
import { calledAs, totalOf } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import { useNow } from "../../hub/_components/clock";
import Shape from "../../subnets/_components/Shape";
import { useTrend } from "../../trending/_components/useTrend";
import { Amount, usePrices } from "../../whales/_components/bits";
import { useSubnets } from "../../whales/_components/follow";
import { useStarred } from "../../whales/_components/starred";
import { warmNet } from "../../whales/_components/SubnetCard";
import { useNames } from "../../whales/_components/useLook";
import { Mark, Pct, Tick } from "./bits";
import Icon from "./Icon";
import { useNows } from "./live";
import type { Desk } from "./Tiles";

type Props = { t: TileState; desk: Desk };
const sideOf = (t: TileState): Side => BOARDS.find((b) => b.key === t.tab)?.key ?? "trending";

/** Its title bar: what the list goes by. */
export function BoardHead({ t, desk }: Props) {
  const on = sideOf(t);
  return (
    <>
      <h2 className="sr-only">Subnets</h2>
      <div className="bd-way" role="group" aria-label="Which subnets">
        {BOARDS.map((b) => (
          <button key={b.key} type="button" aria-pressed={on === b.key} onClick={() => desk.set(t.id, { tab: b.key === "trending" ? undefined : b.key })}>
            {b.key === "stars" ? <><Icon of="star" size={16} /><span className="sr-only">{b.label}</span></> : b.label}
          </button>
        ))}
      </div>
    </>
  );
}

type RowProps = { r: TermRow; /** Its price, as it is written, and in TAO: what lights up when it moves. */ px: string; tao: number | null; /** Its past 24 hours in candles, in the money of the change beside it (trendPage.ts). */ day: string; on: boolean; onNet: (n: number) => void; head: ReactNode; foot: ReactNode };
const Day = memo(Shape);
/** A subnet in the list: its name over its price, its day in candles, and on the right what the list goes by over how the day went. */
function Row({ r, px, tao, day, on, onNet, head, foot }: RowProps) {
  return (
    <button type="button" className="bd-row" data-peek={r.n} aria-current={on || undefined} onPointerDown={() => warmNet(r.n)} onClick={() => onNet(r.n)}>
      <Mark row={r} size={32} />
      <span><b>{r.name}</b><i><Tick value={tao}><Amount says={px} /></Tick></i></span>
      <span className="bd-sh" aria-hidden="true">{day ? <Day shape={day} by={day.length > 32 ? 3 : 1} label="" /> : null}</span>
      <span>{head}<i>{foot}</i></span>
    </button>
  );
}
type NumRow = Omit<RowProps, "head" | "foot"> & { num: string; by: number | null };
/** Drawn again only when one of its own numbers is another one. */
const NumLine = memo(function NumLine({ num, by, ...row }: NumRow) {
  return <Row {...row} head={<b>{num}</b>} foot={<Pct by={by} none={noChange(row.r, "d1")} />} />;
});
const MoveLine = memo(function MoveLine({ ch, when, ...row }: Omit<RowProps, "head" | "foot"> & { ch: number | null; when: string }) {
  return <Row {...row} head={<Pct by={ch} />} foot={<>{when.replace(/ ago$/, "")}{when.endsWith(" ago") ? <span className="bd-ago"> ago</span> : null}</>} />;
});

/** What every row says of its subnet, at the prices now. */
function useLine(desk: Desk, /** What its changes are in, whatever the prices are in. */ of?: "tao") {
  const { live, usd, unit, at } = useNows(desk.view);
  const trend = desk.trend.data;
  const dollars = (of ?? unit) === "usd";
  const days = useMemo(() => new Map(trend?.rows.map((r) => [r.n, (dollars ? r.dayUsd : r.day) ?? ""])), [trend, dollars]);
  return {
    unit,
    usd,
    line: (r: TermRow) => {
      const tao = live(r).px;
      const px = tao === null ? null : unit === "usd" ? tao * usd! : tao;
      const cap = r.cap === null || tao === null || !r.px ? r.cap : (r.cap * tao) / r.px;
      return { r, tao, day: days.get(r.n) ?? "", px: px === null ? "" : priceText(px, unit), cap, by: changeOf(r, "d1", { px: tao, usd, unit, at }, desk.view), on: desk.on === r.n, onNet: desk.focus };
    },
    money: (tao: number) => amountText(unit === "usd" ? tao * usd! : tao, unit).replace(" TAO", ""),
  };
}

/**
 * The subnets to pick from (Jesus, Dec 30, 2026, with a picture of FOMO's list: "u should be able to choose between
 * trending, most holders, top subnets there"): what moves now, the ones with the most holders, the biggest, or the
 * member's own. A tap brings one to the chart, and everything beside it along.
 */
export default function Board({ t, desk }: Props) {
  const side = sideOf(t);
  if (side === "trending") return desk.trend.data ? <Trending page={desk.trend.data} desk={desk} /> : <p className="tm-note">{desk.trend.failed ? "The chain didn\u2019t answer. Trying again." : "Reading the chain"}</p>;
  return side === "stars" ? <Mine desk={desk} /> : <Most key={side} by={side} desk={desk} />;
}

/** Trending, as on its own page: the day's moves over 5% in an hour, the newest on top, those of the thin markets under them. */
function Trending({ page, desk }: { page: TrendPage; desk: Desk }) {
  const { t, hour, moves } = useTrend(page);
  const clock = useNow() ?? t;
  const { line } = useLine(desk, "tao");
  const rows = useMemo(() => new Map(desk.view.rows.map((r) => [r.n, r])), [desk.view]);
  const { traded, thin } = trendLists(page, moves.filter((m) => rows.has(m.netuid)));
  if (!traded.length && !thin.length) return <p className="tm-note">Nothing trending today.</p>;
  const lines = (list: typeof moves) => moving(list, (n) => hour.get(n) ?? null).map(({ m, ch }) => {
    const { r, tao, px, day, on, onNet } = line(rows.get(m.netuid)!);
    return <li key={`${m.netuid}:${m.at}`} data-new={(m.at > page.readAt && m.from === undefined) || undefined}><MoveLine r={r} tao={tao} px={px} day={day} on={on} onNet={onNet} ch={ch} when={moveAge(m.at, clock, m.from)} /></li>;
  });
  return (
    <ul className="bd">
      {lines(traded)}
      {thin.length ? <li className="bd-part">Thin markets</li> : null}
      {lines(thin)}
    </ul>
  );
}

/** This many to begin with, the rest once the end is near: a hundred logos less. */
const FIRST = 40;
/** Every subnet, the one with the most holders on top, or the biggest. */
function Most({ by, desk }: { by: "holders" | "top"; desk: Desk }) {
  const { line, money } = useLine(desk);
  const [all, setAll] = useState(false);
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (all || !end.current) return;
    const eye = new IntersectionObserver(([e]) => e.isIntersecting && setAll(true), { rootMargin: "600px" });
    eye.observe(end.current);
    return () => eye.disconnect();
  }, [all]);
  const rows = desk.view.rows.map((r) => {
    const x = line(r);
    const v = by === "holders" ? (r.own?.[0] ?? null) : x.cap;
    return { x, v };
  }).sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
  if (!rows.some((r) => r.v !== null)) return <p className="tm-note">The chain didn&rsquo;t say. Please try again later.</p>;
  return (
    <ul className="bd">
      {(all ? rows : rows.slice(0, FIRST)).map(({ x, v }) => <li key={x.r.n}><NumLine r={x.r} tao={x.tao} px={x.px} day={x.day} on={x.on} onNet={x.onNet} by={x.by} num={v === null ? "Not known" : by === "holders" ? num(v) : money(v)} /></li>)}
      {all ? null : <li ref={end} aria-hidden="true" />}
    </ul>
  );
}

/** What the member starred: subnets, then wallets. */
function Mine({ desk }: { desk: Desk }) {
  const { line, money } = useLine(desk);
  const nets = (useSubnets() ?? []).flatMap((n) => desk.view.rows.find((r) => r.n === n) ?? []);
  const wallets = useStarred(desk.whales);
  const names = useNames(wallets.some((s) => desk.whales.who[s.w] === undefined));
  const labels = useLabels();
  const { price, amount } = usePrices(desk.whales);
  const more = <button type="button" className="btn-out sg-all" onClick={desk.stars}>Add subnets</button>;
  if (!nets.length && !wallets.length) return <div className="tm-none-yet"><Icon of="star" size={32} /><p>Star a subnet to watch it here</p>{more}</div>;
  return (
    <>
      <ul className="bd">
        {nets.map((r) => {
          const x = line(r);
          return <li key={r.n}><NumLine r={r} tao={x.tao} px={x.px} day={x.day} on={x.on} onNet={x.onNet} by={x.by} num={x.cap === null ? "Not known" : money(x.cap)} /></li>;
        })}
        {wallets.map(({ w, x }) => {
          const { name, sub } = calledAs(w, desk.whales.who[w] ?? names?.[w], labels[w]);
          return <li key={w}><button type="button" className="bd-row" onClick={() => desk.wallet(w)}><span className="bd-w"><Icon of="wallet" size={20} /></span><span><b>{name}</b><i>{sub ?? "Wallet"}</i></span><span className="bd-sh" /><span>{x ? <b>{amount(totalOf(x, price))}</b> : null}</span></button></li>;
        })}
      </ul>
      {more}
      <button type="button" className="btn-out sg-all" onClick={desk.starWallets}>Add wallets</button>
    </>
  );
}

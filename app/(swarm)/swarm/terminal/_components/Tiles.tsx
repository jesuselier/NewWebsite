"use client";

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { IndKey } from "@/lib/hub/chartTools";
import { num, usdPrice } from "@/lib/hub/format";
import { frameOf, FRAMES } from "@/lib/hub/frames";
import { VERDICTS } from "@/lib/hub/holdScore";
import { amountText, priceText } from "@/lib/hub/subnetView";
import { SIZES } from "@/lib/hub/tape";
import { BACKS, COLS, MARKS, TILES, WATCH_COLS, changeOf, colOf, keeps, noChange, seasonOf, seasonWord, sortRows, type Back, type ColKey, type Live, type TermRow, type TermView, type TileState } from "@/lib/hub/terminal";
import type { NewsView } from "@/lib/hub/news";
import type { TrendPage, TrendRow } from "@/lib/hub/trendPage";
import { SPANS, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import { useLiveBars, useLiveMinute, useStill } from "../../hub/_components/liveData";
import { AlertsTile, BagsTile } from "../../portfolio/_components/Tiles";
import MarkCard from "../../portfolio/_components/MarkCard";
import { useKeepTrades, useMarks } from "../../portfolio/_components/useBags";
import CandleView from "../../subnets/_components/CandleView";
import LinkIcons from "../../subnets/_components/LinkIcons";
import Pick from "../../subnets/_components/Pick";
import { ScoreChip } from "../../subnets/_components/Score";
import { setUnit } from "../../subnets/_components/unit";
import { HotList, NewList } from "../../trending/_components/TrendLists";
import { AlertsBell, LevelBell } from "../../_member/Alerts";
import { Amount, Change, Net, NetStar, usePrices } from "../../whales/_components/bits";
import { useSubnets } from "../../whales/_components/follow";
import Moves from "../../whales/_components/Moves";
import NetTrades from "../../whales/_components/NetTrades";
import type { Look } from "../../whales/_components/Sheet";
import { Candles, Ten, warmNet } from "../../whales/_components/SubnetCard";
import Tape from "../../whales/_components/Tape";
import WhaleList from "../../whales/_components/WhaleList";
import { Choose, Mark, Pct, Tick, Toned, UNITS } from "./bits";
import Board, { BoardHead } from "./Board";
import { useChartTools } from "./ChartTools";
import Feed from "./Feed";
import FlowTile from "./FlowTile";
import Icon from "./Icon";
import NetMenu from "./NetMenu";
import News from "./News";
import { useChart, useNows } from "./live";
import Signals, { SaidCard, TraderFace } from "./Signals";
import type { Named, Signals as SignalsState } from "./signals";
import Swap, { SwapHead } from "./Swap";
import { useTravel } from "./useTravel";
import WatchWallets from "./WatchWallets";
import { MonthsTile, TrendTile } from "./TaoTiles";

export type Desk = {
  view: TermView;
  whales: WhaleView;
  /** Trending and the new subnets, asked for when a tile shows them; null: on its way. */
  trend: { data: TrendPage | null; failed: boolean };
  /** What our server has of the news, the same way. */
  news: { data: NewsView | null; failed: boolean };
  /** And of what is posted on Discord. */
  signals: SignalsState;
  named: Named;
  base: string;
  narrow: boolean;
  /** The tile that has the whole window: a watchlist shows every number there. */
  big: string | null;
  /** Changes one tile's own choices. */
  set: (id: string, next: Partial<TileState>) => void;
  /** A subnet was tapped: the charts go to it, or its window opens where there is none. The same function for as long as
   * the page is open, like the four below: a tile whose own numbers stand still is not drawn again (Terminal.tsx). */
  focus: (n: number, at?: number) => void;
  /** A tile's own name was used to go to a subnet (0: TAO): every tile that follows goes along, and a pinned one goes alone. */
  pick: (id: string, n: number) => void;
  look: (l: Look) => void;
  /** A subnet's or a wallet's window. */
  net: (n: number) => void;
  wallet: (w: string) => void;
  /** Opens a tile's own window. */
  edit: (id: string) => void;
  /** Opens every subnet with its star, every big wallet with its own, and what the member holds (`by`: a coin added by hand first). */
  stars: () => void;
  starWallets: () => void;
  hold: (by: boolean) => void;
  /** The subnet the charts are on. */
  on: number | undefined;
  /** The signal that was tapped last: the chart it opened (0: TAO), and how long ago it was posted then (ms). */
  moment: { n: number; ago: number } | null;
  /** Every subnet a chart on this screen shows. */
  charts: readonly number[];
  /** What happens on the chain has a tile of its own here (Activity). */
  told: boolean;
};
type Props = { t: TileState; desk: Desk };

const rowOf = (desk: Desk, n: number | undefined): TermRow | null => desk.view.rows.find((r) => r.n === n) ?? null;
export const spanOf = (t: TileState): SpanKey => (t.back === "d7" ? "7d" : t.back === "d30" ? "30d" : "1d");
const SPAN_BACK: Record<SpanKey, Back> = { "1d": "d1", "7d": "d7", "30d": "d30" };
const backs = (keys: readonly Back[]) => BACKS.filter((b) => keys.includes(b.key));

/** What a tile is called, for its title bar and for who hears the page. */
export function titleOf(t: TileState, desk: Desk): string {
  const row = rowOf(desk, t.n);
  if (t.kind === "chart") return t.n ? (row?.name ?? `Subnet ${t.n}`) : "TAO";
  if (t.kind === "stats") return row?.name ?? "Pick a subnet";
  if (t.kind === "holders" && row) return `${row.name} holders`;
  if (t.kind === "tape" && row) return `${row.name} trades`;
  if (t.kind === "moves" && row) return `${row.name} whales`;
  if (t.kind === "news" && row) return `${row.name} news`;
  if (t.kind === "list" && t.all) return "All subnets";
  return TILES[t.kind].name;
}

/** Whether a title bar has more to say than the tile's name: a price, a subnet, or a choice of its own. */
export const hasHead = (t: TileState, desk: Desk): boolean => ["board", "swap", "tape", "movers", "moves", "whales", "teams", "news"].includes(t.kind) || titleOf(t, desk) !== TILES[t.kind].name;

/** The title bar's words and its one choice. */
export function TileHead({ t, desk }: Props) {
  const title = titleOf(t, desk);
  if (t.kind === "chart" || t.kind === "stats") return <PriceHead t={t} desk={desk} title={title} />;
  if (t.kind === "board") return <BoardHead t={t} desk={desk} />;
  if (t.kind === "swap") return <SwapHead t={t} desk={desk} />;
  const back = t.back ?? (t.kind === "teams" ? "d7" : "d1");
  const pick = (key: Back) => desk.set(t.id, { back: key });
  return (
    <>
      {t.kind === "tape" || t.kind === "moves" ? <Scope t={t} desk={desk} /> : <h2>{title}</h2>}
      {t.kind === "tape" && t.n ? <Choose label="Smallest trade shown" value={t.min ?? SIZES[0].key} options={SIZES} onPick={(min) => desk.set(t.id, { min: min === SIZES[0].key ? undefined : min })} /> : null}
      {t.kind === "news" ? <Choose label="Whose news" value={t.n ? "one" : t.stars ? "stars" : "all"} options={desk.on || t.n ? WHOSE : WHOSE.slice(0, 2)} onPick={(k) => desk.set(t.id, { stars: k === "stars" || undefined, ...(k === "one" ? { go: true, n: desk.on || t.n } : { go: undefined, n: undefined }) })} /> : null}
      {t.kind === "list" && !t.all && !desk.narrow ? <Sides t={t} desk={desk} /> : null}
      {t.kind === "signals" ? <AlertsBell className="wh-star" name={(n) => nameOf(desk, n)} /> : null}
      {t.kind === "movers" ? <Choose label="How far back" value={back} options={backs(["h1", "d1", "d7", "d30", "d90"])} onPick={pick} /> : null}
      {t.kind === "moves" || t.kind === "whales" || t.kind === "teams" ? <Choose label="How far back" value={t.kind === "teams" && !t.back ? "7d" : spanOf(t)} options={t.kind === "moves" ? SPANS.map((x) => ({ key: x.key, label: x.short })) : SPANS} onPick={(k) => pick(SPAN_BACK[k])} /> : null}
    </>
  );
}

/** The trades' and the whale moves' own name is the choice between the subnet on the chart and all of them. */
function Scope({ t, desk }: Props) {
  const row = rowOf(desk, t.n) ?? rowOf(desk, desk.on);
  const [one, all] = t.kind === "tape" ? ["trades", "All trades"] : ["whales", TILES.moves.name];
  if (!row) return <h2>{t.n ? `Subnet ${t.n} ${one}` : all}</h2>;
  return <Choose name label="Which subnets" value={t.n ? "one" : "all"} options={[{ key: "one", label: `${row.name} ${one}` }, { key: "all", label: all }]} onPick={(k) => desk.set(t.id, k === "one" ? { go: true, n: row.n } : { go: undefined, n: undefined })} />;
}

const WHOSE = [
  { key: "all", label: "All subnets" },
  { key: "stars", label: "Watchlist" },
  { key: "one", label: "This subnet" },
] as const;

const SIDES = [
  { key: "nets", label: "Subnets" },
  { key: "wallets", label: "Wallets" },
] as const;
/** The watchlist's two sides: the starred subnets, and the starred wallets. */
function Sides({ t, desk, wide }: Props & { wide?: boolean }) {
  return <Pick wide={wide} label="What it shows" value={t.tab === "wallets" ? "wallets" : "nets"} options={SIDES} onPick={(k) => desk.set(t.id, { tab: k === "wallets" ? k : undefined })} />;
}

/** One subnet's numbers beside a chart of it: its price has been said, and the title bar has room for the tile's two sides. */
const beside = (t: TileState, desk: Desk): boolean => t.kind === "stats" && !desk.narrow && desk.big !== t.id && desk.charts.includes(t.n ?? 0);

function PriceHead({ t, desk, title }: Props & { title: string }) {
  const row = rowOf(desk, t.n);
  const { live, usd, unit, at } = useNows(desk.view);
  const now = row ? live(row) : null;
  const tao = !t.n;
  const px = tao ? usd : now?.px === undefined || now.px === null ? null : unit === "usd" ? now.px * (usd ?? 0) : now.px;
  const was = desk.view.taoWas[0];
  const by = tao ? (usd !== null && was ? usd / was - 1 : null) : row && now ? changeOf(row, "d1", { ...now, at }, desk.view) : null;
  const said = beside(t, desk);
  return (
    <>
      {row && t.kind === "chart" ? <NetStar n={row.n} name={row.name} /> : null}
      <NetMenu view={desk.view} n={t.n ?? 0} title={title} zero={t.kind === "chart"} onPick={(n) => desk.pick(t.id, n)}>
        {px !== null && !said ? <span className="tm-px"><Tick value={tao ? usd : now!.px}><Amount says={tao || unit === "usd" ? usdPrice(px) : priceText(px, "tao")} /></Tick> <Pct by={by} none={row ? noChange(row, "d1") : ""} /></span> : null}
      </NetMenu>
      {row && t.kind === "chart" ? <LinkIcons links={row.links} name={row.name} /> : null}
      {row && said ? <Faces t={t} desk={desk} /> : null}
    </>
  );
}

const FACES = [
  { key: "rating", label: "Rating" },
  { key: "holders", label: "Holders" },
] as const;
/** One subnet's rating, or who holds it (Jesus, Dec 29, 2026: "I should be able to go to a holders tab on the left side if I want to switch to it instead of that rating"). */
function Faces({ t, desk, wide }: Props & { wide?: boolean }) {
  return <Pick wide={wide} label="What it shows" value={t.tab === "holders" ? "holders" : "rating"} options={FACES} onPick={(k) => desk.set(t.id, { tab: k === "holders" ? k : undefined })} />;
}

const NO_MARK: string[] = [];
/** One that was removed since it was picked, or whose trading has not begun. */
const NOT_THERE = "This subnet isn\u2019t trading now. Pick another one.";
const Holders = ({ n, desk }: { n: number; desk: Desk }) => <Ten key={n} bare n={n} mark={NO_MARK} view={desk.whales} onWhale={desk.wallet} />;
export function TileBody({ t, desk }: Props) {
  const { view, whales, narrow } = desk;
  if (t.kind === "chart") return <ChartTile t={t} desk={desk} />;
  if (t.kind === "board") return <Board t={t} desk={desk} />;
  if (t.kind === "swap") return <Swap key={t.tab === "sell" ? `sell${desk.on}` : "buy"} row={rowOf(desk, desk.on)} sell={t.tab === "sell"} desk={desk} />;
  if (t.kind === "signals") return <>{narrow ? <AlertsBell className="al-row" words="Get signals on your phone" name={(n) => nameOf(desk, n)} /> : null}<Signals {...desk.signals} rows={narrow ? 15 : 40} named={desk.named} view={view} tao={desk.charts.length > 0} onNet={desk.focus} /></>;
  if (t.kind === "list") return <ListTile t={t} desk={desk} />;
  if (t.kind === "stats") return <StatsTile t={t} desk={desk} />;
  if (t.kind === "holders") return !t.n ? <p className="tm-note">Tap a subnet to see who owns it.</p> : rowOf(desk, t.n) ? <Holders n={t.n} desk={desk} /> : <p className="tm-note">{NOT_THERE}</p>;
  if (t.kind === "feed") return <Feed view={whales} page={desk.trend.data} rows={narrow ? 12 : 60} onNet={desk.focus} />;
  if (t.kind === "news") return <News key={t.n ?? 0} view={view} whales={whales} fresh={desk.trend.data?.fresh} {...desk.news} n={t.n} stars={t.stars} posts={desk.told} rows={narrow ? 15 : 40} onNet={desk.focus} onStars={desk.stars} />;
  if (t.kind === "trending" || t.kind === "fresh") return <PairsTile t={t} desk={desk} />;
  if (t.kind === "movers") return <MoversTile t={t} desk={desk} />;
  if (t.kind === "tape") return t.n ? <NetTrades view={whales} n={t.n} min={t.min} rows={narrow ? 30 : 60} onWallet={desk.wallet} /> : <Tape view={whales} rows={narrow ? 12 : 60} onNet={desk.focus} />;
  if (t.kind === "moves") return <Moves view={whales} span={spanOf(t)} only={t.n} rows={narrow ? 8 : 40} onWallet={desk.wallet} onNet={desk.net} />;
  if (t.kind === "flow") return <FlowTile desk={desk} />;
  if (t.kind === "whales") return <WhaleList view={whales} span={spanOf(t)} rows={narrow ? 8 : 40} onWhale={desk.wallet} />;
  if (t.kind === "teams") return <TeamsTile t={t} desk={desk} />;
  if (t.kind === "wallet") return <BagsTile view={view} codes={whales.codes} onCoin={(n) => (n || desk.charts.length ? () => desk.focus(n) : null)} onHold={desk.hold} />;
  if (t.kind === "alerts") return <AlertsTile view={view} whales={whales} page={desk.trend.data} onLook={(l) => (l.w ? desk.look(l) : l.n ? desk.focus(l.n) : null)} />;
  if (t.kind === "trend") return <TrendTile view={view} />;
  if (t.kind === "months") return <MonthsTile view={view} tall={narrow} />;
  return <SeasonTile desk={desk} />;
}

// ---------- a chart

/** A coin's name, as an alert says it. */
const nameOf = (desk: Desk, n: number): string => (n ? (rowOf(desk, n)?.name ?? `Subnet ${n}`) : "TAO");

/** Over the chart, two rows of six: the market, then what the score goes by (Jesus, Dec 30, 2026: "the important scoring notes u can have where it says market cap, etc. up there"). */
const STRIP: readonly (ColKey | "liquid" | "own" | "top10")[] = ["cap", "vol", "liquid", "own", "top10", "score", "revenue", "inflation", "team", "holders", "pool", "removal"];
const STRIP_WORDS = { liquid: ["Liquidity", "The TAO in its pool"], own: ["Holders", "Wallets with at least one of its tokens"], top10: ["Top 10 hold", "The ten biggest wallets\u2019 part of all its tokens"] } as const;
function Strip({ row, desk }: { row: TermRow; desk: Desk }) {
  const { live, usd, unit } = useNows(desk.view);
  const now = live(row);
  const said = (key: (typeof STRIP)[number]) => {
    if (key === "liquid") return amountText(unit === "usd" ? row.pool * usd! : row.pool, unit).replace(" TAO", "");
    if (key === "own" || key === "top10") return row.own === null ? <i className="tm-none">Not known</i> : key === "own" ? num(row.own[0]) : `${Math.round(row.own[1] * 100)}%`;
    return <Cell r={row} col={key} now={now} view={desk.view} />;
  };
  return (
    <dl className="tm-strip">
      {STRIP.map((key) => {
        const [word, title] = key === "liquid" || key === "own" || key === "top10" ? STRIP_WORDS[key] : [colOf(key).short, colOf(key).label];
        return <div key={key}><dt title={title}>{word}</dt><dd>{said(key)}</dd></div>;
      })}
    </dl>
  );
}

const NO_LEAD: readonly number[] = [];
const NO_INDS: readonly IndKey[] = [];

function ChartTile({ t, desk }: Props) {
  const n = t.n ?? 0;
  const data = useChart(n);
  const row = rowOf(desk, n);
  const { live, usd, unit: chosen, at } = useNows(desk.view);
  const unit = n === 0 ? "usd" : chosen;
  const now = row ? live(row).px : null;
  const price = n === 0 ? usd : now === null ? null : unit === "usd" ? (usd === null ? null : now * usd) : now;
  const bars = useLiveBars(n === 0);
  const got = typeof data === "object" ? data : null;
  // TAO's price is read apart from the chain's blocks
  const minute = useLiveMinute(n === 0);
  const trip = useTravel({ n, unit, data: got, chosen: t.range, ago: desk.moment?.n === n ? desk.moment.ago : undefined, big: desk.big === t.id, at: minute ?? at, price, bars, onRange: (key) => desk.set(t.id, { range: key }) });
  const p = (v: number) => priceText(v, unit, true);
  useKeepTrades(desk.view, desk.whales.codes, n > 0);
  const about = useCallback((k: number) => (k === 0 ? 1 : (desk.whales.price[k] ?? 0)), [desk.whales]);
  const { trades, b } = useMarks(n, about, { now: n === 0 ? 1 : now, usd, unit });
  const { aside, tools } = useChartTools({ n, unit, candles: trip.candles, row: trip.row, from: trip.from, lead: trip.lead ?? NO_LEAD, inds: t.ind ?? NO_INDS, onInds: (ind) => desk.set(t.id, { ind }), p, more: <LevelBell key={n} n={n} name={titleOf(t, desk)} now={n === 0 ? usd : now === null || usd === null ? null : now * usd} /> });
  // who spoke of it, over the candle of that moment
  const said = useMemo(() => desk.signals.data?.signals.filter((s) => s.who !== undefined && desk.named.get(s.id)?.includes(n)) ?? [], [desk.signals.data, desk.named, n]);
  const marks = useMemo(() => [...trades, ...said.map((s) => ({ t: s.at, buy: false, voice: `who${s.who}`, face: <TraderFace who={s.who!} /> }))], [trades, said]);
  if (n > 0 && !row) return <p className="tm-note">{NOT_THERE}</p>;
  if (data === "wait") return <p className="tm-note tm-soon">Reading the prices</p>;
  if (data === "failed") return <p className="tm-note">The prices didn&rsquo;t load. They are asked for again in a minute.</p>;
  if (n > 0 && !data.since) return <p className="tm-note">Too new for a chart. It needs a few more hours of prices.</p>;
  return (
    <>
    {row ? <Strip row={row} desk={desk} /> : null}
    <CandleView
      key={`${n}${unit}`}
      name={titleOf(t, desk)}
      ranges={FRAMES}
      range={trip.range}
      onRange={trip.pick}
      candles={trip.candles}
      open={trip.open}
      p={p}
      full={(v) => priceText(v, unit)}
      amount={(v) => amountText(v, unit)}
      aside={<>{desk.narrow || usd === null ? null : <Pick label="Prices in" value={chosen} options={UNITS} onPick={setUnit} />}{aside}</>}
      tools={tools}
      roam={trip.roam}
      frames
      traded={trip.traded}
      marks={marks}
      card={(on, x, low) => (on[0] < trades.length ? <MarkCard one on={on.map((i) => trades[i])} x={x} low={low} b={b} /> : <SaidCard on={on.map((i) => said[i - trades.length])} x={x} low={low} />)}
    >
      {trip.candles.length ? null : <p className="tm-note tm-soon">{trip.failed ? "The prices didn\u2019t load. Trying again." : trip.busy ? "Reading the prices" : `Too new for ${frameOf(trip.range).label} candles.`}</p>}
    </CandleView>
    </>
  );
}

// ---------- trending and the new subnets

function PairsTile({ t, desk }: Props) {
  const { data, failed } = desk.trend;
  const { cut } = t;
  const keep = useMemo(() => cut && ((r: TrendRow, now: Pick<Live, "px" | "usd">) => keeps(r, cut, now)), [cut]);
  if (!data) return <p className="tm-note">{failed ? "The chain didn\u2019t answer. Trying again." : "Reading the chain"}</p>;
  if (t.kind === "fresh") return <NewList page={data} base={desk.base} onLook={desk.focus} />;
  return (
    <>
      <CutLine t={t} desk={desk} left={data.rows.filter((r) => keeps(r, t.cut, { px: r.px, usd: data.taoUsd })).length} of={data.rows.length} />
      <HotList page={data} base={desk.base} onLook={desk.focus} keep={keep} />
    </>
  );
}

/** How many subnets a list's filters leave, and the way back to all of them. */
function CutLine({ t, desk, left, of }: Props & { left: number; of: number }) {
  if (!t.cut) return null;
  return <p className="tm-count tm-left"><span>{left} of {of} subnets</span><button type="button" className="tm-link" onClick={() => desk.set(t.id, { cut: undefined })}>Clear filters</button></p>;
}

// ---------- the watchlist

function Cell({ r, col, now, view, gone = "" }: { r: TermRow; col: ColKey; now: Live; view: TermView; /** What stands for a change nobody could read. */ gone?: string }) {
  const { kind } = colOf(col);
  const { px, usd, unit } = now;
  const amount = (tao: number) => amountText(unit === "usd" ? tao * usd! : tao, unit).replace(" TAO", "");
  if (kind === "price") {
    const v = px === null ? null : unit === "usd" ? px * usd! : px;
    return v === null ? <i className="tm-none">None</i> : <Tick value={px}>{priceText(v, unit, true)}</Tick>;
  }
  if (kind === "change") return <Pct by={changeOf(r, col as Back, now, view)} none={noChange(r, col as Back) || gone} />;
  if (kind === "score") return r.score === null || !r.verdict ? <i className="tm-none">None</i> : <ScoreChip score={r.score} verdict={r.verdict} />;
  if (kind === "mark") {
    const m = r.marks?.[MARKS.indexOf(col as (typeof MARKS)[number])];
    return m ? <Toned tone={m.tone}>{m.text}</Toned> : <i className="tm-none">Not known</i>;
  }
  const tao = col === "cap" ? (r.cap !== null && r.px && px !== null ? (r.cap * px) / r.px : r.cap) : r[col as "vol" | "in1" | "in7"];
  if (tao === null) return <i className="tm-none">Not known</i>;
  if (kind === "signed") return <b className={tao >= 0 ? "up" : "dn"}>{tao >= 0 ? "+" : "-"}{amount(Math.abs(tao))}</b>;
  return <>{amount(tao)}</>;
}

/** A computer's watchlist starts with this many rows, and has all of them once the one half way down is in sight: a hundred logos less to begin with. */
const ROWS = 60;
const EVERY: readonly ColKey[] = COLS.map((c) => c.key);
type RowProps = Pick<Live, "px" | "usd" | "unit" | "at"> & { r: TermRow; cols: readonly ColKey[]; view: TermView; on: boolean; onNet: (n: number) => void };
/** Drawn again only when a number in it changed, or it is the one the charts are on: a tap on a subnet is two rows, not the list. */
const WatchRow = memo(function WatchRow({ r, cols, view, on, onNet, px, usd, unit, at }: RowProps) {
  const now = { px, usd, unit, at };
  return (
    <tr aria-current={on || undefined} onPointerDown={() => warmNet(r.n)} onClick={(e) => (e.target as Element).closest(".wh-star") || onNet(r.n)}>
      <th scope="row"><div><NetStar n={r.n} name={r.name} /><button type="button" data-peek={r.n}><Mark row={r} size={28} /><span><b>{r.name}</b>{r.tag ? <small>{r.tag}</small> : null}</span></button></div></th>
      {cols.map((c) => <td key={c}><Cell r={r} col={c} now={now} view={view} /></td>)}
    </tr>
  );
});
/** What the member starred, subnets or wallets; on a phone the switch between them stands over the list. */
function ListTile({ t, desk }: Props) {
  return (
    <>
      {desk.narrow && !t.all ? <Sides wide t={t} desk={desk} /> : null}
      {t.tab === "wallets" && !t.all ? <WatchWallets view={desk.whales} wide={desk.big === t.id} onWallet={desk.wallet} onAdd={desk.starWallets} /> : <NetList t={t} desk={desk} />}
    </>
  );
}
/** The subnets the member starred, and no others (Jesus, Dec 29, 2026: "it's a watchlist I'm supposed to star things to add
 * to my watchlist"); a list told to has every subnet, each with its star. */
function NetList({ t, desk }: Props) {
  const { view, narrow } = desk;
  const starred = useSubnets();
  const { live, usd, unit } = useNows(view);
  const [open, setOpen] = useState(false);
  const body = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    const half = body.current?.rows[ROWS / 2];
    if (narrow || open || !half) return;
    const eye = new IntersectionObserver(([e]) => e.isIntersecting && setOpen(true));
    eye.observe(half);
    return () => eye.disconnect();
  }, [narrow, open]);
  // a tile that takes the whole screen does it at once, and fills with every number a moment later; it gives them up at once
  const own = t.cols ?? WATCH_COLS;
  const wide = desk.big === t.id;
  const later = useDeferredValue(wide ? EVERY : own);
  const cols = wide ? later : own;
  const all = useMemo(() => (t.all ? view.rows : (starred ?? []).flatMap((n) => view.rows.find((r) => r.n === n) ?? [])), [t.all, starred, view.rows]);
  const rows = t.cut ? all.filter((r) => keeps(r, t.cut, live(r))) : all;
  const sorted = t.sort ? sortRows(rows, t.sort, t.up === true, live, view) : rows;
  const shown = open ? sorted : sorted.slice(0, narrow ? 12 : ROWS);
  // the first tap puts the most on top, the second the least, the third the list's own order
  const order = (key: ColKey) => desk.set(t.id, t.sort !== key ? { sort: key, up: undefined } : t.up ? { sort: undefined, up: undefined } : { up: true });
  const more = <button type="button" className="btn-out sg-all" onClick={desk.stars}>Add subnets</button>;
  if (!all.length) return <div className="tm-none-yet"><Icon of="star" size={32} /><p>Star a subnet to watch it here</p>{more}</div>;
  return (
    <>
      <CutLine t={t} desk={desk} left={rows.length} of={all.length} />
      <div className="tm-scroll">
        <table className="tm-table">
          <thead>
            <tr>
              <th scope="col">Subnet</th>
              {cols.map((c) => (
                <th key={c} scope="col" aria-sort={t.sort === c ? (t.up ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => order(c)}>{colOf(c).short}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={body}>
            {shown.map((r) => <WatchRow key={r.n} r={r} cols={cols} view={view} on={desk.on === r.n} onNet={desk.focus} px={live(r).px} usd={usd} unit={unit} at={live(r).at} />)}
          </tbody>
        </table>
      </div>
      {narrow && shown.length < sorted.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {sorted.length}</button> : null}
      {t.all ? null : more}
    </>
  );
}

// ---------- one subnet's numbers

const STAT_COLS: readonly ColKey[] = ["h1", "d7", "d30", "cap", "vol", "in1", "revenue", "inflation", "team", "holders", "pool", "removal"];
function StatsTile({ t, desk }: Props) {
  const { view, base } = desk;
  const { live } = useNows(view);
  const row = rowOf(desk, t.n);
  if (!row) return <p className="tm-note">Pick a subnet at the top of this tile.</p>;
  const said = beside(t, desk);
  const faces = said ? null : <Faces wide t={t} desk={desk} />;
  if (t.tab) return <>{faces}<Holders n={row.n} desk={desk} /></>;
  const now = live(row);
  // three columns of a name over its number: all twelve at a glance (Jesus, Dec 29, 2026: "on one screen")
  return (
    <div className="tm-stats">
      {faces}
      {row.score !== null && row.verdict ? (
        <p className="tm-score" data-v={row.verdict}><b>{row.score}</b><span>{VERDICTS[row.verdict]}<i>{row.why ?? "Trade or Hold score"}</i></span><a href={`${base}/${row.slug}`}>Open page</a></p>
      ) : <p className="tm-score"><span>No score yet</span><a href={`${base}/${row.slug}`}>Open page</a></p>}
      <dl>
        {STAT_COLS.map((c) => <div key={c}><dt title={colOf(c).label}>{colOf(c).short}</dt><dd><Cell r={row} col={c} now={now} view={view} gone="Not known" /></dd></div>)}
      </dl>
      {/* its candles fill the room a tall tile has left, where no chart of it stands beside it (terminal.css) */}
      {said || desk.narrow || now.px === null ? null : <Candles key={row.n} bare first="90d" n={row.n} name={row.name} now={now.unit === "usd" ? now.px * now.usd! : now.px} unit={now.unit} usd={view.taoUsd} from={view.at} prices={desk.whales.price} />}
    </div>
  );
}

// ---------- the biggest gains and falls

const WAYS = [
  { key: "up", label: "Up" },
  { key: "dn", label: "Down" },
] as const;
function MoversTile({ t, desk }: Props) {
  const { view, narrow } = desk;
  const { live } = useNows(view);
  const still = useStill() !== null;
  const [way, setWay] = useState<"up" | "dn">("up");
  const back = t.back ?? "d1";
  const among = view.rows.filter((r) => keeps(r, t.cut, live(r)));
  const all = among.flatMap((r) => {
    const by = changeOf(r, back, live(r), view);
    return by === null || Math.abs(by) < 0.0005 || by > 0 !== (way === "up") ? [] : [{ r, by }];
  });
  all.sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
  const most = Math.abs(all[0]?.by ?? 1);
  return (
    <>
      <CutLine t={t} desk={desk} left={among.length} of={view.rows.length} />
      <div className="wh-bar"><Pick label="Which way" value={way} options={WAYS} onPick={setWay} /><p className="tm-count">{all.length} of {among.length}<span> subnets</span></p></div>
      <ul className="tm-rows">
        {all.slice(0, narrow ? 12 : 40).map(({ r, by }) => (
          <li key={r.n}>
            <button type="button" onClick={() => desk.focus(r.n)}>
              <Mark row={r} size={28} />
              <b>{r.name}</b>
              <Pct by={by} />
              <span className="tm-bar" aria-hidden="true"><i className={way} style={{ width: `${Math.max(1, (Math.abs(by) / most) * 100)}%` }} /></span>
            </button>
          </li>
        ))}
      </ul>
      {all.length ? null : <p className="tm-note">{back !== "h1" ? "None over this time." : still ? "No new blocks in the past hour." : "The last hour is being read. It shows here in a few minutes."}</p>}
    </>
  );
}

// ---------- the teams

const TEAM_WAYS = [
  { key: "out", label: "Moved out" },
  { key: "in", label: "Grew" },
] as const;
/** What each subnet's team did with its own token. Out of its wallets is not always sold, so the page says "moved". */
export function TeamList({ view, span, rows, onNet }: { view: WhaleView; span: SpanKey; rows: number; onNet: (n: number) => void }) {
  const { price, amount } = usePrices(view);
  const [way, setWay] = useState<"out" | "in">("out");
  const [open, setOpen] = useState(false);
  const i = SPANS.findIndex((s) => s.key === span) + 2;
  const known = view.team.filter((x) => x[i] !== null);
  const all = known.flatMap((x) => {
    const [n, held] = x;
    const by = x[i] as number;
    const was = held - by;
    // rewards come in all day, and a swap of a few coins is no news
    const real = Math.abs(by * price(n)) >= 5 && Math.abs(by) >= was * 0.005;
    return real && by < 0 === (way === "out") ? [{ n, by, part: was > 0 ? by / was : null }] : [];
  });
  all.sort((a, b) => Math.abs(b.by) * price(b.n) - Math.abs(a.by) * price(a.n));
  const shown = open ? all : all.slice(0, rows);
  return (
    <>
      <div className="wh-bar"><Pick label="Which teams" value={way} options={TEAM_WAYS} onPick={setWay} /><p className="tm-count">{all.length} of {known.length}<span> teams</span></p></div>
      <ul className="tm-rows">
        {shown.map(({ n, by, part }) => (
          <li key={n}>
            <button type="button" data-peek={n} onClick={() => onNet(n)}>
              <Net n={n} nets={view.nets} size={28} />
              <span className="tm-by"><Change tao={by * price(n)} amount={amount} />{part === null ? null : <i>{Math.abs(part) >= 0.995 && part < 0 ? "All of it" : `${Math.abs(part * 100).toFixed(Math.abs(part) < 0.1 ? 1 : 0)}% of its tokens`}</i>}</span>
            </button>
          </li>
        ))}
      </ul>
      {all.length ? null : <p className="tm-note">{known.length ? "None over this time." : "That day could not be read from the chain. Please try again later."}</p>}
      {all.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {all.length}</button> : null}
    </>
  );
}
const TeamsTile = ({ t, desk }: Props) => <TeamList view={desk.whales} span={t.back ? spanOf(t) : "7d"} rows={desk.narrow ? 12 : 200} onNet={desk.net} />;

// ---------- subnets against TAO

const SEASONS = [
  { back: "d90", label: "90 days" },
  { back: "d30", label: "30 days" },
  { back: "d7", label: "7 days" },
] as const;
function SeasonTile({ desk }: { desk: Desk }) {
  const { live } = useNows(desk.view);
  const all = SEASONS.map((s) => ({ ...s, ...seasonOf(desk.view.rows, s.back, (r) => live(r).px) })).filter((s) => s.of > 0);
  if (!all.length) return <p className="tm-note">Not known.</p>;
  const [head] = all;
  const best = desk.view.rows.flatMap((r) => {
    const by = changeOf(r, head.back, { ...live(r), unit: "tao" }, desk.view);
    return by !== null && by > 0 ? [{ r, by }] : [];
  }).sort((a, b) => b.by - a.by).slice(0, desk.narrow ? 5 : 20);
  return (
    <div className="tm-season">
      <p><b>{Math.round((head.beat / head.of) * 100)}%</b><span>{seasonWord(head.beat / head.of)}<i>{head.beat} of {head.of} subnets beat TAO in {head.label}</i></span></p>
      <dl>
        {all.map((s) => (
          <div key={s.back}><dt>{s.label}</dt><dd aria-hidden="true"><i style={{ width: `${(s.beat / s.of) * 100}%` }} /></dd><dd>{Math.round((s.beat / s.of) * 100)}%</dd></div>
        ))}
      </dl>
      {best.length ? (
        <>
          <h3>Ahead of TAO, {head.label}</h3>
          <ul className="tm-rows">
            {best.map(({ r, by }) => <li key={r.n}><button type="button" data-peek={r.n} onPointerDown={() => warmNet(r.n)} onClick={() => desk.focus(r.n)}><Mark row={r} size={28} /><b>{r.name}</b><Pct by={by} /></button></li>)}
          </ul>
        </>
      ) : null}
    </div>
  );
}

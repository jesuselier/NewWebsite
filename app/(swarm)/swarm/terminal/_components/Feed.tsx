"use client";

import { memo, useMemo, useState } from "react";
import { activity, since, type Act } from "@/lib/hub/activity";
import { rawOfAddress } from "@/lib/hub/tape";
import type { TrendPage } from "@/lib/hub/trendPage";
import { MOVE_USD, calledAs, type WhaleView } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import { useNow } from "../../hub/_components/clock";
import Logo from "../../subnets/_components/Logo";
import Pick from "../../subnets/_components/Pick";
import { useTrend } from "../../trending/_components/useTrend";
import { usePrices } from "../../whales/_components/bits";
import { useFollowed, useSubnets } from "../../whales/_components/follow";
import { useNames } from "../../whales/_components/names";
import { warmNet } from "../../whales/_components/SubnetCard";
import { useTape } from "../../whales/_components/tapeStore";
import { Pct } from "./bits";

const SHOW = [
  { key: "all", label: "All" },
  { key: "trade", label: "Trades" },
  { key: "move", label: "Moves" },
  { key: "mine", label: "Starred" },
] as const;
type Show = (typeof SHOW)[number]["key"];
/** A trade is news from this much, in dollars; one by a wallet the member follows always is. */
const NEWS_USD = 1_000;

/** One thing that happened, as a row: the subnet, who did it, how much and when. */
export function ActRow({ a, view, name, amount, what, now, fresh, onNet }: { a: Act; view: Pick<WhaleView, "nets">; /** What to call a trade's wallet. */ name: (raw: string) => string; amount: (tao: number) => string; /** Its words, when they are not a trade's own. */ what?: string; now: number; fresh: boolean; onNet: (n: number) => void }) {
  const net = view.nets[a.n];
  return (
    <li className="tm-act" data-new={fresh || undefined}>
      <button type="button" data-peek={a.n} onPointerDown={() => warmNet(a.n)} onClick={() => onNet(a.n)}>
        <Logo netuid={a.n} name={net?.name ?? `Subnet ${a.n}`} logo={net?.logo ?? null} size={32} />
        <span className="tm-what"><b>{net?.name ?? `Subnet ${a.n}`}</b><i>{what ?? (a.is === "trade" ? `${a.both ? "Traded" : a.buy ? "Bought" : "Sold"}${a.times ? ` ${a.times} times` : ""} by ${name(a.w)}` : a.is === "move" ? "Trending" : a.is === "lock" ? `Locked by ${name(a.w)}` : "New subnet")}</i></span>
        <span className="tm-by">{a.is === "trade" || a.is === "whale" ? <b className={a.is === "trade" && a.both ? undefined : a.buy ? "up" : "dn"}>{amount(a.tao)}</b> : a.is === "move" ? <Pct by={a.ch} /> : a.is === "lock" ? <b>{amount(a.tao)}</b> : <b>New</b>}<i>{a.is === "whale" ? "Past 24H" : since(now - a.at)}</i></span>
      </button>
    </li>
  );
}

/** Everything that happens in one list, the newest on top: trades, moves over 5% in an hour, the day's whale moves, new subnets. */
function Feed({ view, page, rows, onNet }: { view: WhaleView; page: TrendPage | null; rows: number; onNet: (n: number) => void }) {
  const tape = useTape(view.codes);
  return <List view={view} page={page ?? NO_PAGE} waiting={page === null} rows={rows} onNet={onNet} tape={tape} />;
}
const NO_PAGE: TrendPage = { at: 0, taoUsd: null, taoHour: [], readAt: 0, rows: [], moves: [], fresh: [], shut: [] };

function List({ view, page, waiting, rows, onNet, tape }: { view: WhaleView; page: TrendPage; waiting: boolean; rows: number; onNet: (n: number) => void; tape: ReturnType<typeof useTape> }) {
  const [show, setShow] = useState<Show>("all");
  const [opened] = useState(() => Date.now());
  const { price, usd, amount } = usePrices(view);
  const labels = useLabels();
  const { moves } = useTrend(page);
  const name = useNames(view);
  const wallets = useFollowed();
  const nets = useSubnets();
  const mine = useMemo(() => new Set(wallets.map(rawOfAddress)), [wallets]);
  const clock = useNow() ?? view.at;
  const now = Math.max(tape.at ?? 0, clock);
  const whales = (view.moves["1d"] ?? []).map((move) => ({ move, tao: move[2] * price(move[1]) })).filter((x) => Math.abs(x.tao) * (usd ?? 200) >= MOVE_USD * 0.9);
  const all = activity({ trades: tape.trades, moves, whales, fresh: page.fresh, min: NEWS_USD / (usd ?? 200), mine, now });
  const ours = (a: Act) => (nets?.includes(a.n) ?? false) || (a.is === "trade" ? mine.has(a.w) : a.is === "whale" && wallets.includes(a.w));
  const shown = all.filter((a) => (show === "all" ? true : show === "mine" ? ours(a) : show === "trade" ? a.is === "trade" || a.is === "whale" : a.is === "move" || a.is === "new")).slice(0, rows);
  return (
    <>
      <div className="wh-bar"><Pick label="What to show" value={show} options={SHOW} onPick={setShow} /></div>
      {shown.length ? (
        <ul className="tm-rows tm-feed">
          {shown.map((a) => <ActRow key={a.key} a={a} view={view} name={name} amount={amount} what={a.is === "whale" ? `${a.buy ? "Bought" : "Sold"} by ${calledAs(a.w, view.who[a.w], labels[a.w]).name}` : undefined} now={now} fresh={a.at > opened} onNet={onNet} />)}
        </ul>
      ) : (
        <p className="tm-note">{waiting && !tape.block ? "Reading the chain" : show === "mine" ? "Star a subnet or a wallet, and what happens there shows up here." : "Nothing yet. New ones show up here on their own."}</p>
      )}
    </>
  );
}

export default memo(Feed);

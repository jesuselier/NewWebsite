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
  { key: "mine", label: "Following" },
] as const;
type Show = (typeof SHOW)[number]["key"];
/** A trade is news from this much, in dollars; one by a wallet the member follows always is. */
const NEWS_USD = 1_000;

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
  const what = (a: Act) => (a.is === "trade" || a.is === "whale" ? `${a.buy ? "Bought" : "Sold"} by ${a.is === "trade" ? name(a.w) : calledAs(a.w, view.who[a.w], labels[a.w]).name}` : a.is === "move" ? "Over 5% in an hour" : "New subnet");
  return (
    <>
      <div className="wh-bar"><Pick label="What to show" value={show} options={SHOW} onPick={setShow} /></div>
      {shown.length ? (
        <ul className="tm-rows tm-feed">
          {shown.map((a) => {
            const net = view.nets[a.n];
            return (
              <li key={a.key} data-new={a.at > opened || undefined}>
                <button type="button" onPointerDown={() => warmNet(a.n)} onClick={() => onNet(a.n)}>
                  <Logo netuid={a.n} name={net?.name ?? `Subnet ${a.n}`} logo={net?.logo ?? null} size={32} />
                  <span className="tm-what"><b>{net?.name ?? `Subnet ${a.n}`}</b><i>{what(a)}</i></span>
                  <span className="tm-by">{a.is === "trade" || a.is === "whale" ? <b className={a.buy ? "up" : "dn"}>{amount(a.tao)}</b> : a.is === "move" ? <Pct by={a.ch} /> : <b>New</b>}<i>{a.is === "whale" ? "Past 24h" : since(now - a.at)}</i></span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tm-note">{waiting && !tape.block ? "Reading the chain" : show === "mine" ? "Follow a subnet or a wallet with its star, and what happens there shows up here." : "Nothing yet. New ones show up here on their own."}</p>
      )}
    </>
  );
}

export default memo(Feed);

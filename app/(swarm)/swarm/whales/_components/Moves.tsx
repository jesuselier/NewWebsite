"use client";

import { memo, useState } from "react";
import { ACT_WORDS, MOVE_USD, calledAs, moveRows, soldWords, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import { isYesNo, useBack } from "../../_member/back";
import { useLabels } from "../../_member/labels";
import Logo from "../../subnets/_components/Logo";
import Pick from "../../subnets/_components/Pick";
import { Net, Owner, Star, usePrices } from "./bits";
import { useFollowed } from "./follow";
import { warmNet } from "./SubnetCard";

const SHOW = [
  { key: "all", label: "All" },
  { key: "added", label: "Added" },
  { key: "sold", label: "Sold" },
  { key: "mine", label: "Starred" },
] as const;
type Show = (typeof SHOW)[number]["key"];

/** Every wallet that added or sold $100,000 or more of one subnet's token over the span, the biggest first; what one wallet
    sold is one row, with how much of its bag went (Dec 29, 2026: one that left 20 subnets was 5 rows of "Sold"). A tap on the
    subnet opens the subnet, anywhere else on the row the wallet's holdings (Jesus, Dec 28, 2026: "if I click on an address
    it should show me holdings quickly / If I click on the subnet it should show me the subnet quickly"). `whole`: whale watch, where the starred
    wallets have a view of their own, and so have those who add and those who sell. */
function Moves({ view, span, rows = 10, only, whole, on, onWallet, onNet }: { view: WhaleView; span: SpanKey; rows?: number; only?: number | null; whole?: boolean; /** The wallet shown beside the list. */ on?: string | null; onWallet: (w: string) => void; onNet: (n: number) => void }) {
  const { price, usd, amount } = usePrices(view);
  const [show, setShow] = useState<Show>("all");
  const [open, setOpen] = useBack(whole ? "moves-all" : "moves-tile-all", false, isYesNo);
  const mine = useFollowed();
  const labels = useLabels();
  const list = view.moves[span];
  if (!list) return <p className="wh-none">That day could not be read from the chain. Please try again later.</p>;
  const min = (MOVE_USD * 0.9) / (usd ?? 200);
  const big = list.filter((m) => (!only || m[1] === only) && Math.abs(m[2]) * price(m[1]) >= min);
  const held = new Map([...view.movers, ...view.whales].map((x) => [x.w, x]));
  const hits = moveRows(big, (w) => held.get(w), price).filter((r) => show === "all" || (show === "mine" ? mine.includes(r.w) : r.up === (show === "added")));
  const shown = open ? hits : hits.slice(0, rows);
  return (
    <div className="wh-moves">
      {whole ? null : <div className="wh-bar"><Pick label="Which moves" value={show} options={SHOW} onPick={setShow} /></div>}
      {shown.length ? (
        <ul className="wh-list">
          {shown.map((r) => {
            const n = r.nets[0];
            return (
              <li key={`${r.w}${r.up ? n : ""}`} data-on={r.w === on || undefined}>
                <button type="button" className="wh-mw" onClick={() => onWallet(r.w)}><Owner w={r.w} who={view.who[r.w]} /></button>
                <span className="wh-act"><b className={r.up ? "up" : "dn"}>{r.up ? ACT_WORDS.added : soldWords(r)}</b>{r.fresh ? <i>New position</i> : null}</span>
                {r.nets.length === 1 ? (
                  <button type="button" className="wh-mn" data-peek={n} onPointerDown={() => warmNet(n)} onClick={() => onNet(n)}><Net n={n} nets={view.nets} size={24} /></button>
                ) : (
                  <span className="wh-tops">{r.nets.slice(0, 3).map((x) => <Logo key={x} netuid={x} name={view.nets[x]?.name ?? `Subnet ${x}`} logo={view.nets[x]?.logo ?? null} size={28} />)}<i>{r.nets.length} subnets</i></span>
                )}
                <strong>{amount(r.tao)}</strong>
                <Star w={r.w} name={calledAs(r.w, view.who[r.w], labels[r.w]).name} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="wh-none">{show === "mine" && !mine.length ? "Tap the star next to a wallet to track it here." : "No move of $100,000 or more here."}</p>
      )}
      {hits.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(() => true)}>Show all {hits.length}</button> : null}
    </div>
  );
}

export default memo(Moves);

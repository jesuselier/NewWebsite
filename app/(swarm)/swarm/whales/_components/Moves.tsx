"use client";

import { useState } from "react";
import { ACT_WORDS, MOVE_USD, actOf, actTone, shortWallet, type Move, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import Pick from "../../subnets/_components/Pick";
import { Net, Owner, usePrices } from "./bits";
import { useFollowed } from "./follow";

const SHOW = [
  { key: "all", label: "All" },
  { key: "added", label: "Added" },
  { key: "sold", label: "Sold" },
  { key: "mine", label: "Following" },
] as const;
type Show = (typeof SHOW)[number]["key"];

/** Every wallet that added, sold or sent $100,000 or more of one token over the span, the biggest first. */
export default function Moves({ view, span, rows = 10, only, onMove }: { view: WhaleView; span: SpanKey; rows?: number; only?: number | null; onMove: (m: Move) => void }) {
  const { price, usd, amount } = usePrices(view);
  const [show, setShow] = useState<Show>("all");
  const [open, setOpen] = useState(false);
  const mine = useFollowed();
  const list = view.moves[span];
  if (!list) return <p className="wh-none">That day could not be read from the chain. Please try again later.</p>;
  const min = (MOVE_USD * 0.9) / (usd ?? 200);
  const hits = list.filter((m) => {
    const act = actOf(m);
    // tokens sent are one line, told by the wallet they left
    if (act === "received" && m[3] !== null && !mine.includes(m[0])) return false;
    if (only && m[1] !== only) return false;
    if (Math.abs(m[2]) * price(m[1]) < min) return false;
    return show === "all" || (show === "mine" ? mine.includes(m[0]) || (m[3] !== null && mine.includes(m[3])) : show === "added" ? act === "added" || act === "staked" : act === "sold" || act === "unstaked");
  });
  const shown = open ? hits : hits.slice(0, rows);
  return (
    <div className="wh-moves">
      <div className="wh-bar"><Pick label="Which moves" value={show} options={SHOW} onPick={setShow} /></div>
      {shown.length ? (
        <ul className="wh-list">
          {shown.map((m) => {
            const act = actOf(m);
            return (
              <li key={`${m[0]}${m[1]}`}>
                <button type="button" onClick={() => onMove(m)}>
                  <Owner w={m[0]} who={view.who[m[0]]} />
                  <span className="wh-act"><b className={actTone(act) ?? undefined}>{ACT_WORDS[act]}</b>{act === "sent" && m[3] ? <i>to {view.who[m[3]]?.name ?? shortWallet(m[3])}</i> : null}</span>
                  <Net n={m[1]} nets={view.nets} />
                  <strong>{amount(m[2] * price(m[1]))}</strong>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="wh-none">{show === "mine" && !mine.length ? "Tap the star next to a wallet to follow it." : "No move of $100,000 or more here."}</p>
      )}
      {hits.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {hits.length}</button> : null}
    </div>
  );
}

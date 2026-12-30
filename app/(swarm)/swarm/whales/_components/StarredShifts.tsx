"use client";

import { useState } from "react";
import { CHANGE_USD, shiftWords, shiftsOf, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import { Net, Owner, usePrices } from "./bits";
import { useStarred } from "./starred";
import { warmNet } from "./SubnetCard";
import { useNames } from "./useLook";

/** Everything the starred wallets have more or less of than before, from $1,000: a wallet somebody watches is news long before $100,000. */
export default function StarredShifts({ view, span, rows = 10, onWallet, onNet }: { view: WhaleView; span: SpanKey; rows?: number; onWallet: (w: string) => void; onNet: (n: number) => void }) {
  const list = useStarred(view);
  const names = useNames(list.some((s) => view.who[s.w] === undefined));
  const { price, usd, amount } = usePrices(view);
  const [open, setOpen] = useState(false);
  const all = shiftsOf(list.flatMap((s) => (s.x && !s.wait ? [s.x] : [])), span, price, CHANGE_USD / (usd ?? 200));
  const shown = open ? all : all.slice(0, rows);
  if (!shown.length) return <p className="wh-none">{list.some((s) => s.wait) ? "Reading the chain" : "Nothing changed by $1,000 or more."}</p>;
  return (
    <div className="wh-moves">
      <ul className="wh-list">
        {shown.map((s) => (
          <li key={`${s.w}${s.n}`}>
            <button type="button" className="wh-mw" onClick={() => onWallet(s.w)}><Owner w={s.w} who={view.who[s.w] ?? names?.[s.w]} /></button>
            <span className="wh-act"><b>{shiftWords(s)}</b></span>
            <button type="button" className="wh-mn" data-peek={s.n} onPointerDown={() => warmNet(s.n)} onClick={() => onNet(s.n)}><Net n={s.n} nets={view.nets} size={24} /></button>
            <strong className={s.tao > 0 ? "up" : "dn"}>{s.tao > 0 ? "+" : "-"}{amount(s.tao)}</strong>
          </li>
        ))}
      </ul>
      {all.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {all.length}</button> : null}
    </div>
  );
}

"use client";

import { useState } from "react";
import { bytesOf } from "@/lib/hub/myWallet";
import { isWallet } from "@/lib/hub/walletLook";
import { SPANS, calledAs, flowOf, totalOf, type WhaleView } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import { Change, Star, usePrices } from "../../whales/_components/bits";
import { toggleFollow, useFollowed } from "../../whales/_components/follow";
import { useStarred } from "../../whales/_components/starred";
import { useNames } from "../../whales/_components/useLook";
import Icon from "./Icon";

/** The watchlist's other side (Jesus, Dec 29, 2026: "whale watch stars should be able to be put onto the watchlist on
 * terminal"): the same stars as on Whale watch, what each wallet has in subnets and what that changed by. `wide`: it has
 * the whole window, and room for the month. */
export default function WatchWallets({ view, wide, onWallet, onAdd }: { view: WhaleView; wide: boolean; onWallet: (w: string) => void; onAdd: () => void }) {
  const list = useStarred(view);
  const names = useNames(list.some((s) => view.who[s.w] === undefined));
  const labels = useLabels();
  const { price, amount } = usePrices(view);
  const more = <button type="button" className="btn-out sg-all" onClick={onAdd}>Add wallets</button>;
  if (!list.length) return <div className="tm-none-yet"><Icon of="star" size={32} /><p>Star a wallet to watch it here</p>{more}</div>;
  const spans = SPANS.slice(0, wide ? 3 : 2);
  return (
    <>
      <div className="tm-scroll">
        <table className="tm-table tm-wallets">
          <thead><tr><th scope="col">Wallet</th><th scope="col">Worth</th>{spans.map((s) => <th key={s.key} scope="col">{s.short}</th>)}</tr></thead>
          <tbody>
            {list.map(({ w, x, wait }) => {
              const { name, sub } = calledAs(w, view.who[w] ?? names?.[w], labels[w]);
              return (
                <tr key={w} onClick={(e) => (e.target as Element).closest(".wh-star") || onWallet(w)}>
                  <th scope="row"><div><Star w={w} name={name} /><button type="button"><span><b>{name}</b>{sub ? <small>{sub}</small> : null}</span></button></div></th>
                  <td>{x ? amount(totalOf(x, price)) : ""}</td>
                  {spans.map((s) => <td key={s.key}>{wait ? <i className="wh-flat">Reading</i> : <Change tao={x && flowOf(x, s.key, price)} amount={amount} none="0" />}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {more}
    </>
  );
}

/** Every big wallet with its star, found by name or address; any other one by its whole address. */
export function WalletStars({ view }: { view: WhaleView }) {
  const on = useFollowed();
  const labels = useLabels();
  const { price, amount } = usePrices(view);
  const [text, setText] = useState("");
  // the starred ones that are not among the biggest stand first, and stay while the window is open
  const [first] = useState(() => on.filter((w) => !view.whales.some((x) => x.w === w)));
  const names = useNames(first.length > 0);
  const nameOf = (w: string) => calledAs(w, view.who[w] ?? names?.[w], labels[w]).name;
  const worth = new Map(view.whales.map((x) => [x.w, totalOf(x, price)]));
  const q = text.trim();
  const all = [...first, ...worth.keys()].filter((w) => `${w} ${nameOf(w)}`.toLowerCase().includes(q.toLowerCase()));
  const shown = all.length || !isWallet(q) || !bytesOf(q) ? all : [q];
  return (
    <div className="tm-nets">
      <label className="sg-find"><span className="sr-only">Find a wallet by name or address</span><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Name or address" autoComplete="off" spellCheck={false} /></label>
      <ul data-many>
        {shown.map((w) => <li key={w}><button type="button" aria-pressed={on.includes(w)} onClick={() => toggleFollow(w)}><b>{nameOf(w)}</b><i>{worth.has(w) ? amount(worth.get(w)!) : ""}</i><Icon of="star" size={24} /></button></li>)}
      </ul>
      {shown.length ? null : <p className="tm-note">No wallet matches. Paste a whole address to star any wallet.</p>}
    </div>
  );
}

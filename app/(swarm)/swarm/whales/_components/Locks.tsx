"use client";

import { memo, useState, type ReactNode } from "react";
import { biggestOf, endWords, partWords, type Lock } from "@/lib/hub/locks";
import { monthDay } from "@/lib/hub/subnetView";
import { calledAs, type WhaleView } from "@/lib/hub/whales";
import { useLabels } from "../../_member/labels";
import { Net, Owner, Star, usePrices } from "./bits";
import { warmNet } from "./SubnetCard";

const ROWS = 8;
type Taps = { /** The wallet shown beside the list. */ on?: string | null; onWallet: (w: string) => void; onNet: (n: number) => void };

/**
 * Who locked a subnet's tokens (Jesus, Jan 1, 2027: "can we have something that tracks major conviction locks for subnets as
 * well, major ones"): the major locks made lately, the newest first, and the biggest that stand. Tokens that are locked
 * can't be sold, so each row says how much of the subnet that is and when it can be.
 */
function Locks({ view, ...taps }: { view: WhaleView } & Taps) {
  const { price, amount } = usePrices(view);
  const locks = view.locks;
  if (!locks) return <p className="wh-none">The locks could not be read from the chain. Please try again later.</p>;
  const held = new Map<string, Lock>(locks.top.map((x) => [`${x[0]} ${x[1]}`, x]));
  const top = [...biggestOf(locks)].sort((a, b) => b[2] * price(b[0]) - a[2] * price(a[0]));
  const row = (key: string, w: string, n: number, tao: number, note: (string | null)[]) => <Row key={key} view={view} w={w} n={n} note={note} worth={amount(tao)} {...taps} />;
  return (
    <div className="wh-moves">
      <h2>New locks over $50,000</h2>
      {locks.fresh.length ? (
        <Some>{locks.fresh.map(([block, at, n, w, tokens, tao]) => row(`${block} ${n} ${w}`, w, n, tao, [monthDay(at * 1_000), partWords(tokens, locks.supply[n]), endWords(held.get(`${n} ${w}`))]))}</Some>
      ) : (
        <p className="wh-none">None in the past 90 days.</p>
      )}
      <h2>Biggest locks</h2>
      <Some>{top.map((x) => row(`${x[0]} ${x[1]}`, x[1], x[0], x[2] * price(x[0]), [partWords(x[2], locks.supply[x[0]]), endWords(x)]))}</Some>
    </div>
  );
}

function Some({ children }: { children: ReactNode[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ul className="wh-list wh-lk">{open ? children : children.slice(0, ROWS)}</ul>
      {!open && children.length > ROWS ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {children.length}</button> : null}
    </>
  );
}

/** One lock: a tap on the subnet opens the subnet, anywhere else on the row what the wallet holds. */
function Row({ view, w, n, note, worth, on, onWallet, onNet }: { view: WhaleView; w: string; n: number; note: (string | null)[]; worth: string } & Taps) {
  const label = useLabels()[w];
  return (
    <li data-on={w === on || undefined}>
      <button type="button" className="wh-mw" onClick={() => onWallet(w)}><Owner w={w} who={view.who[w]} /></button>
      <span className="wh-lkn">{note.map((x) => (x ? <i key={x}>{x}</i> : null))}</span>
      <button type="button" className="wh-mn" data-peek={n} onPointerDown={() => warmNet(n)} onClick={() => onNet(n)}><Net n={n} nets={view.nets} size={24} /></button>
      <strong>{worth}</strong>
      <Star w={w} name={calledAs(w, view.who[w], label).name} />
    </li>
  );
}

export default memo(Locks);

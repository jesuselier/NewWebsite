"use client";

import { useState, type FormEvent } from "react";
import { MOST_WALLETS, type Holding } from "@/lib/hub/bags";
import { bytesOf } from "@/lib/hub/myWallet";
import type { TermRow } from "@/lib/hub/terminal";
import { shortWallet } from "@/lib/hub/whales";
import { Mark } from "../../terminal/_components/bits";
import { Nets } from "../../terminal/_components/EditTile";
import Icon from "../../terminal/_components/Icon";
import { putOwn, toggleWallet, useOwn, useWallets } from "./store";

/** One public address, checked before it is kept. */
export function AddWallet({ first }: { first?: boolean }) {
  const wallets = useWallets();
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const save = (e: FormEvent) => {
    e.preventDefault();
    const w = text.trim();
    if (!bytesOf(w)) return setWrong("That is not a Bittensor address. It starts with a 5 and has 48 characters.");
    if (wallets.includes(w)) return setWrong("That one is here already.");
    toggleWallet(w);
    setText("");
  };
  return (
    <form className="tm-ask pf-ask" onSubmit={save}>
      <label>
        <span>Bittensor address</span>
        <input value={text} onChange={(e) => { setText(e.target.value); setWrong(null); }} placeholder="5..." autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={wrong !== null || undefined} />
      </label>
      <button type="submit" className={first ? "pf-go" : "btn-out"}>{first ? "Show my portfolio" : "Add wallet"}</button>
      <p role={wrong ? "alert" : undefined}>{wrong ?? "The public address only. It stays in this browser."}</p>
    </form>
  );
}

/** Everything the portfolio is made of: the wallets, and what was typed in by hand. */
export default function Wallets({ rows, by }: { rows: readonly TermRow[] | null; by?: boolean }) {
  const wallets = useWallets();
  const own = useOwn();
  const [pick, setPick] = useState(by ?? false);
  const put = (n: number, x: number | null) => putOwn(x === null ? own.filter((h) => h[0] !== n) : own.some((h) => h[0] === n) ? own.map((h): Holding => (h[0] === n ? [n, x] : h)) : [...own, [n, x]]);
  return (
    <div className="pf-mine">
      <header className="mw-top"><h2>What you hold</h2></header>
      <h3>Wallets</h3>
      {wallets.length ? (
        <ul className="tm-order">
          {wallets.map((w) => <li key={w}><b>{shortWallet(w)}</b><button type="button" onClick={() => toggleWallet(w)}><span className="sr-only">Remove wallet {shortWallet(w)}</span><Icon of="close" size={20} /></button></li>)}
        </ul>
      ) : null}
      {wallets.length < MOST_WALLETS ? <AddWallet /> : null}
      <h3>By hand, for coins on an exchange</h3>
      {own.length ? (
        <ul className="tm-order">
          {own.map(([n, x]) => {
            const row = rows?.find((r) => r.n === n) ?? null;
            const name = n === 0 ? "TAO" : (row?.name ?? `Subnet ${n}`);
            return (
              <li key={n}>
                <Mark row={row} size={28} />
                <b>{name}</b>
                <input className="pf-much" inputMode="decimal" defaultValue={x || ""} placeholder="0" aria-label={`How many ${name}`} onChange={(e) => { const v = Number(e.target.value.replace(/[,\s]/g, "")); if (Number.isFinite(v) && v >= 0) put(n, v); }} />
                <button type="button" onClick={() => put(n, null)}><span className="sr-only">Remove {name}</span><Icon of="close" size={20} /></button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {!pick ? <button type="button" className="btn-out pf-add" onClick={() => setPick(true)}><Icon of="plus" size={20} />Add a coin</button> : rows ? (
        <Nets rows={rows} zero="TAO" is={(n) => own.some((h) => h[0] === n)} onPick={(n) => { if (!own.some((h) => h[0] === n)) put(n, 0); setPick(false); }} />
      ) : <p className="tm-note">Reading the chain</p>}
    </div>
  );
}

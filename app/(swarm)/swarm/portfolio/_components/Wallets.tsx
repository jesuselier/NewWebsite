"use client";

import { useRef, useState } from "react";
import { MOST_WALLETS, type Holding } from "@/lib/hub/bags";
import { typed } from "@/lib/hub/format";
import { bytesOf } from "@/lib/hub/myWallet";
import type { TermRow } from "@/lib/hub/terminal";
import { shortWallet } from "@/lib/hub/whales";
import { Mark } from "../../terminal/_components/bits";
import { Nets } from "../../terminal/_components/EditTile";
import Icon from "../../terminal/_components/Icon";
import { homeIs } from "./home";
import { putOwn, toggleWallet, useOwn, useWallets } from "./store";

/** One public address, checked before it is kept. `paste`: a button that takes what was copied, and shows the portfolio when it is one. `onAdd`: who keeps it in place of this. */
export function AddWallet({ first, paste, onAdd }: { first?: boolean; paste?: boolean; onAdd?: (w: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const wallets = useWallets();
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const save = (said: string) => {
    const w = said.trim();
    if (!bytesOf(w)) return setWrong("That is not a Bittensor address. It starts with a 5 and has 48 characters.");
    if (wallets.includes(w)) return setWrong("That one is here already.");
    if (onAdd) return onAdd(w);
    toggleWallet(w);
    homeIs("portfolio");
    setText("");
  };
  // a browser that doesn't let a page read what was copied: the field, ready for a paste by hand
  const take = async () => {
    const copied = await navigator.clipboard?.readText?.().catch(() => "");
    field.current?.focus();
    if (!copied?.trim()) return;
    setText(copied.trim().slice(0, 100));
    save(copied);
  };
  return (
    <form className="tm-ask pf-ask" onSubmit={(e) => { e.preventDefault(); save(text); }}>
      <label>
        <span className={paste ? "sr-only" : undefined}>{paste ? "Your Bittensor address" : "Bittensor address"}</span>
        <input ref={field} value={text} onChange={(e) => { setText(e.target.value); setWrong(null); }} placeholder={paste ? "Your address, 5..." : "5..."} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={wrong !== null || undefined} />
      </label>
      {paste ? <button type="button" className="hi-paste" onClick={take}>Paste</button> : null}
      <button type="submit" className={first ? "pf-go" : "btn-out"}>{first ? "Show my portfolio" : "Add wallet"}</button>
      <p role={wrong ? "alert" : undefined}>{wrong ?? (paste ? "The public address only: it can\u2019t move your coins. It stays in this browser." : "The public address only. It stays in this browser.")}</p>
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
                <input className="pf-much" inputMode="decimal" defaultValue={x || ""} placeholder="0" aria-label={`How many ${name}`} onChange={(e) => put(n, typed(e.target.value))} />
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

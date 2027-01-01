"use client";

import { useState } from "react";
import { since } from "@/lib/hub/activity";
import { etTime, num, usdPrice } from "@/lib/hub/format";
import Pick from "../../subnets/_components/Pick";
import TradeMark from "../../subnets/_components/TradeMark";
import { Mark, Pct } from "../../terminal/_components/bits";
import { warmNet } from "../../whales/_components/SubnetCard";
import { PnlKey } from "./pnlAsk";
import type { Bagful } from "./useBags";

const FACES = [
  { key: "holds", label: "Holdings" },
  { key: "trades", label: "Recent trades", short: "Trades" },
] as const;
export type Face = (typeof FACES)[number]["key"];
/** What is held, or what was bought and sold (Jesus, Dec 29, 2026: "it should also have recent trades w/ something to indicate entries and something to indicate sells"). */
export const Faces = ({ on, onPick, wide }: { on: Face; onPick: (next: Face) => void; wide?: boolean }) => <Pick wide={wide} label="What it shows" value={on} options={FACES} onPick={onPick} />;

export const priceWords = (x: number, unit: "usd" | "tao"): string => (unit === "usd" ? usdPrice(x) : num(x, 4));

/** Every trade of the member's own wallets that was found on the chain, the newest on top, with what each sale made. */
export default function Trades({ b, first, small, onCoin, onCard }: { b: Bagful; /** How many before the button for the rest. */ first: number; /** In a tile. */ small?: boolean; onCoin: (n: number) => (() => void) | null; /** A sale's card (PnlCard.tsx); none for somebody else's trades. */ onCard?: (of: string) => void }) {
  const [all, setAll] = useState(false);
  const { trades, past, seeking, unit, money, signed, now, wallets, hide } = b;
  if (!wallets.length) return <p className="wh-none">Add your wallet, and every trade shows up here.</p>;
  const whose = b.theirs ? "" : "your ";
  if (!trades.length) return <p className="wh-none" role="status">{past.failed ? "The chain is slow, asking again" : seeking ? `Looking for ${whose}trades` : "No trades yet"}</p>;
  const shown = all ? trades : trades.slice(0, first);
  return (
    <>
      <div className="pf-cols" aria-hidden="true" data-pics={!!onCard || undefined}><span>Trade</span><span>Price</span><span>When</span><span>Profit</span><span>Amount</span></div>
      <ul className={onCard ? "pf-pics" : undefined}>
        {shown.map((t) => {
          const go = onCoin(t.n);
          const price = t.price === null ? "" : priceWords(t.price, unit);
          const inside = (
            <>
              <Mark row={t.row ?? { n: t.n, name: `Subnet ${t.n}`, logo: null }} size={small ? 28 : 36} />
              <span className="pf-name"><b>{t.row?.name ?? `Subnet ${t.n}`}</b><i><TradeMark buy={t.buy} /><b className={t.buy ? "up" : "dn"}>{t.buy ? "Bought" : "Sold"}</b><u>{price ? `at ${price}, ` : ""}{since(now - t.t)}</u></i></span>
              <span className="pf-px">{price}</span>
              <span className="pf-when">{etTime(t.t)}</span>
              <span className="pf-gain">{t.gain === null ? null : <><b className={/^[+]/.test(signed(t.gain)) ? "up" : /^-/.test(signed(t.gain)) ? "dn" : "tm-flat"}>{signed(t.gain)}</b><Pct by={t.by} none="" /></>}</span>
              <strong>{t.worth === null ? "" : hide ? money(0) : money(t.worth)}</strong>
            </>
          );
          return <li key={`${t.b}${t.n}${t.buy}`}>{go ? <button type="button" data-peek={t.n} onPointerDown={() => warmNet(t.n)} onClick={go}>{inside}</button> : <div>{inside}</div>}{onCard && t.was && t.by !== null ? <PnlKey of={`${t.n} ${t.b}`} what={`${t.row?.name ?? `Subnet ${t.n}`}, sold ${etTime(t.t)}`} onCard={onCard} /> : null}</li>;
        })}
      </ul>
      {trades.length > first && !all ? <button type="button" className="btn-out pf-all" onClick={() => setAll(true)}>Show all {trades.length}</button> : null}
      {seeking && shown.length === trades.length ? <p className="pf-note" role="status">Looking for {whose}older trades</p> : null}
    </>
  );
}

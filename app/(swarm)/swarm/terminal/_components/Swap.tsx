"use client";

import { useState } from "react";
import { num, usdAmount } from "@/lib/hub/format";
import { TILES, type TermRow, type TileState } from "@/lib/hub/terminal";
import { poolOf, quote } from "@/lib/hub/tradeCost";
import { useHeldKnown } from "../../portfolio/_components/past";
import { useHidden, useWallets } from "../../portfolio/_components/store";
import { Mark } from "./bits";
import { useNows } from "./live";
import type { Desk } from "./Tiles";

const TAO = [1, 5, 10, 25];
const TOKENS = [10, 100, 1_000];
const PARTS = [0.25, 0.5, 0.75, 1];
const MOST = 1e9;

/** Its title bar: the two ways a trade can go. */
export function SwapHead({ t, desk }: { t: TileState; desk: Desk }) {
  const sell = t.tab === "sell";
  return (
    <>
      <h2 className="sr-only">{TILES.swap.name}</h2>
      <div className="tsw-way" role="group" aria-label="Buy or sell">
        <button type="button" className="up" aria-pressed={!sell} onClick={() => desk.set(t.id, { tab: undefined })}>Buy</button>
        <button type="button" className="dn" aria-pressed={sell} onClick={() => desk.set(t.id, { tab: "sell" })}>Sell</button>
      </div>
    </>
  );
}

const dollars = (x: number): string => (x < 100_000 ? `$${num(x, 2)}` : usdAmount(x));
const amount = (x: number): string => num(x, x < 1 ? 5 : x < 100 ? 4 : x < 10_000 ? 2 : 0);
/** What was typed, as a number: "1,000.5" is one, and so is nothing. */
const asked = (text: string): number => Math.min(MOST, Number(text.replaceAll(",", "")) || 0);

/**
 * What a trade would get now (Jesus, Dec 30, 2026: "it's jus ta giant 0 maybe make it look better like a more finished
 * product / how much in alpha ur receiving, etc."): an amount in, and out of the subnet's own pool what the chain would
 * give for it (tradeCost.ts, held to the chain's own answers). The trade itself is not there yet, and the button says so
 * ("buy/sell you can have a coming soon teaser"). What a sale starts from is what the member's wallets hold, when they
 * have shown them (Portfolio).
 */
export default function Swap({ row, sell, desk }: { row: TermRow | null; sell: boolean; desk: Desk }) {
  const { usd, live } = useNows(desk.view);
  const wallets = useWallets();
  const { now } = useHeldKnown();
  const hide = useHidden();
  const [text, setText] = useState<string | null>(null);
  if (!row) return <p className="tm-note">Tap a subnet to trade it.</p>;
  const px = live(row).px;
  const pool = poolOf({ netuid: row.n, priceTao: px, poolTao: row.pool, alphaInTao: row.deep?.[0], feeRate: row.deep?.[1] });
  const held = hide || !wallets.length || !wallets.every((w) => now.has(w)) ? null : wallets.reduce((s, w) => s + (sell ? (new Map(now.get(w)!.h).get(row.n) ?? 0) : (now.get(w)!.f ?? 0)), 0);
  const sizes = !sell ? TAO.map((x) => ({ say: `${x}`, x })) : held ? PARTS.map((p) => ({ say: p === 1 ? "Max" : `${p * 100}%`, x: held * p })) : TOKENS.map((x) => ({ say: num(x), x }));
  const typed = text ?? (sell && held ? amount(held) : String(sizes[sell ? 1 : 0].x));
  const pay = asked(typed);
  const got = pool && quote(pool, sell, pay);
  const worth = (x: number, tokens: boolean): string => (usd === null || (tokens && px === null) ? "" : dollars(x * usd * (tokens ? px! : 1)));
  const coin = (tokens: boolean) => <b><Mark row={tokens ? row : null} size={20} /><span>{tokens ? row.name : "TAO"}</span></b>;
  return (
    <div className="tsw">
      <div>
        <label className="tsw-box">
          <input type="text" inputMode="decimal" autoComplete="off" value={typed} aria-label={`You pay, in ${sell ? row.name : "TAO"}`} onFocus={(e) => e.target.select()} onChange={(e) => { const v = e.target.value.replace(/[^\d.,]/g, ""); if (v.length <= 14) setText(v); }} />
          {coin(sell)}
          <i>Pay {worth(pay, sell)}</i>
          {held === null ? null : <i>{num(held, held < 1 ? 4 : held < 10_000 ? 2 : 0)} held</i>}
        </label>
        <p className="tsw-box" aria-live="polite">
          <output>{got ? amount(got.get) : pool ? "0" : ""}</output>
          {coin(!sell)}
          <i>Get {got ? worth(got.get, !sell) : null}</i>
          {got ? <i data-tone={got.impact >= 0.05 ? "risk" : got.impact >= 0.01 ? "mid" : undefined}>{got.impact < 0.0001 ? "No" : `${num(got.impact * 100, 2)}%`} impact</i> : null}
        </p>
      </div>
      <ul>{sizes.map((s) => <li key={s.say}><button type="button" aria-pressed={Math.abs(pay - s.x) <= s.x * 1e-4} aria-label={`${s.say} ${sell ? row.name : "TAO"}`} onClick={() => setText(sell && held ? amount(s.x) : String(s.x))}>{s.say}</button></li>)}</ul>
      {pool ? <dl className="tsw-facts"><div><dt>1 {row.name}</dt><dd>{num(pool.price, 4)} TAO</dd></div><div><dt>Fee</dt><dd>{num(pool.fee * 100, 2)}%</dd></div></dl> : null}
      <p className={`tsw-go ${sell ? "dn" : "up"}`}><b>{sell ? "Sell" : "Buy"} {row.name}</b><span>Coming soon</span></p>
    </div>
  );
}

"use client";

import { useMemo, useState } from "react";
import { num } from "@/lib/hub/format";
import type { TapeCodes } from "@/lib/hub/tape";
import type { TermView } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import type { WhaleView } from "@/lib/hub/whales";
import { Mark, Pct } from "../../terminal/_components/bits";
import { useNows } from "../../terminal/_components/live";
import type { Look } from "../../whales/_components/Sheet";
import { warmNet } from "../../whales/_components/SubnetCard";
import Alerts from "./Alerts";
import First from "./First";
import { useHeldNow } from "./past";
import { PnlCard, PnlKey } from "./pnlAsk";
import { useOwn, useWallets } from "./store";
import Trades, { Faces, priceWords, type Face } from "./Trades";
import { useBags } from "./useBags";
import WorthNow, { Hide, walletsWord } from "./WorthNow";

// The Terminal's Portfolio (Jesus, Dec 29, 2026: "My own should be portfolio"): what the Portfolio page knows, in tiles. The
// same wallets, kept in the same place, so nothing is typed in twice.

const NONE: readonly string[] = [];
/** Whether anything is known to be held. */
export const useAny = (): boolean => useWallets().length + useOwn().length > 0;
/** The coins held now, the most valuable first (0: TAO); null until every wallet was read or would not be: coins added by hand are known before them. `on` false: no wallet is read for it. `view`'s own prices: the order does not change with every block. */
export function useCoins(view: TermView, on = true): readonly number[] | null {
  const all = useWallets();
  const wallets = on ? all : NONE;
  const own = useOwn();
  const { now, failed } = useHeldNow(wallets);
  return useMemo(() => {
    if (!failed && wallets.some((w) => !now.has(w))) return null;
    const px = new Map(view.rows.map((r) => [r.n, r.px ?? 0]));
    const worth = new Map<number, number>();
    for (const [n, x] of [...wallets.flatMap((w) => now.get(w)?.h ?? []), ...own]) worth.set(n, (worth.get(n) ?? 0) + x * (n === 0 ? 1 : (px.get(n) ?? 0)));
    return [...worth].filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]).map(([n]) => n);
  }, [view, wallets, own, now, failed]);
}

type OfBags = { view: TermView; codes: TapeCodes; /** Null for TAO where no chart can go to it. */ onCoin: (n: number) => (() => void) | null; onHold: (by: boolean) => void };
export function BagsTile(props: OfBags) {
  return useAny() ? <Bags {...props} /> : <First onHand={() => props.onHold(true)} />;
}
function Bags({ view, codes, onCoin, onHold }: OfBags) {
  const b = useBags(view, codes);
  const [face, setFace] = useState<Face>("holds");
  const [card, setCard] = useState<string | null>(null);
  if (b.waiting) return <p className="tm-note">{b.lost ? <>The chain didn&rsquo;t answer. Trying again.</> : "Reading your wallet"}</p>;
  return (
    <div className="pf-tile">
      <WorthNow b={b} side={<span className="pf-do"><Hide on={b.hide} /><button type="button" className="btn-out" onClick={() => onHold(false)}>{walletsWord(b.wallets.length)}</button></span>} />
      <Faces wide on={face} onPick={setFace} />
      {face === "trades" ? <div className="pf-hold pf-deals"><Trades b={b} first={30} small onCoin={onCoin} onCard={setCard} /></div> : b.rows.length ? (
        <ul className="tm-rows pf-rows pf-pics">
          {b.rows.map((r) => {
            const go = onCoin(r.n);
            const inside = (
              <>
                <Mark row={r.row} size={28} />
                <b>{r.row?.name ?? "TAO"}</b>
                <i>{r.entry !== null ? `at ${priceWords(r.entry, b.unit)}` : b.hide ? "" : num(r.tokens, r.tokens < 100 ? 2 : 0)}</i>
                <strong>{b.money(r.worth)}</strong>
                {r.gain === null && b.seeking ? <u>Reading</u> : <Pct by={r.by} none="" />}
              </>
            );
            return <li key={r.n}>{go ? <button type="button" data-peek={r.n || undefined} onPointerDown={() => r.n && warmNet(r.n)} onClick={go}>{inside}</button> : <div>{inside}</div>}{r.since === null ? null : <PnlKey of={`${r.n}`} what={r.row?.name ?? `Subnet ${r.n}`} onCard={setCard} />}</li>;
          })}
        </ul>
      ) : <p className="tm-note">Nothing in this wallet yet.</p>}
      {card ? <PnlCard b={b} of={card} onClose={() => setCard(null)} /> : null}
    </div>
  );
}

export function AlertsTile({ view, whales, page, onLook }: { view: TermView; whales: WhaleView; page: TrendPage | null; onLook: (look: Look) => void }) {
  const ns = useCoins(view);
  const any = useAny();
  const { at } = useNows(view);
  return ns?.length ? <Alerts bare page={page} view={view} whales={whales} ns={ns} now={Math.floor(at / 60_000) * 60_000} onLook={onLook} /> : <p className="tm-note">{ns === null ? "Reading your wallet" : any ? "Nothing in this wallet yet." : "Add your wallet, and big moves in what you hold show up here."}</p>;
}

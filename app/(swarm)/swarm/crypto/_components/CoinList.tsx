"use client";

import { memo, useMemo } from "react";
import { HOLD_WORDS, sortCoins, type CoinRow, type CoinSort, type CoinsView } from "@/lib/hub/coins";
import { VERDICTS } from "@/lib/hub/holdScore";
import { compactUsd, usdPrice } from "@/lib/hub/format";
import { isYesNo, useBack } from "../../_member/back";
import Pick from "../../subnets/_components/Pick";
import { ScoreChip } from "../../subnets/_components/Score";
import Shape from "../../subnets/_components/Shape";
import { CoinLogo, Momentum, Move, useCoinPrice } from "./bits";

export const SORTS: readonly { key: CoinSort; label: string; short?: string }[] = [
  { key: "size", label: "Largest" },
  { key: "mom", label: "Momentum" },
  { key: "score", label: "Trade or Hold", short: "Hold" },
];
const FIRST = 20;
const isSort = (x: unknown): x is CoinSort => SORTS.some((s) => s.key === x);

/** Every main coin, a line each: its price and changes, a month of candles, its momentum and its score. A tap opens it. */
export default function CoinList({ view, onOpen }: { view: CoinsView; onOpen: (s: string) => void }) {
  const [by, setBy] = useBack<CoinSort>("crypto-sort", "size", isSort);
  const [all, setAll] = useBack("crypto-all", false, isYesNo);
  const price = useCoinPrice(view.at);
  const rows = useMemo(() => sortCoins(view.rows, by), [view.rows, by]);
  return (
    <section className="wh-card cy-coins" aria-labelledby="cy-coins">
      <div className="cy-head">
        <h2 id="cy-coins">Coins</h2>
        <Pick label="Which first" value={by} options={SORTS} onPick={(next) => setBy(() => next)} />
      </div>
      <div className="cy-cols" aria-hidden="true">
        <span>Coin</span><span>Price</span><span>24 hours</span><span>7 days</span><span>30 days</span><span>Past month</span><span>Momentum</span><span>Market cap</span><span>Trade or Hold</span>
      </div>
      <ul>
        {(all ? rows : rows.slice(0, FIRST)).map((r) => <li key={r.s}><Row r={r} px={price(r)} onOpen={onOpen} /></li>)}
      </ul>
      {all || rows.length <= FIRST ? null : <button type="button" className="btn-out cy-all" onClick={() => setAll(() => true)}>Show all {rows.length}</button>}
    </section>
  );
}

const Row = memo(function Row({ r, px, onOpen }: { r: CoinRow; px: number; onOpen: (s: string) => void }) {
  return (
    <button type="button" className="cy-row" onClick={() => onOpen(r.s)}>
      <CoinLogo coin={r} size={40} />
      <span className="cy-who"><b>{r.s}</b><i>{r.name}</i></span>
      <strong className="cy-px" data-long={usdPrice(px).length > 10 || undefined}>{usdPrice(px)}</strong>
      <span className="cy-ch"><Move now={px} was={r.was[0]} /></span>
      <span className="cy-ch cy-wide"><Move now={px} was={r.was[1]} /></span>
      <span className="cy-ch cy-wide"><Move now={px} was={r.was[2]} /></span>
      <span className="cy-sh"><Shape shape={r.shape} label={`${r.name}, past month`} /></span>
      <span className="cy-mo"><Momentum row={r} /></span>
      <span className="cy-cap cy-wide">{r.out === null ? <i className="wh-flat">Not known</i> : compactUsd(r.out * px)}</span>
      <span className="cy-so">{r.score ? <><ScoreChip score={r.score.score} verdict={r.score.verdict} /><em><span className="pk-l">{VERDICTS[r.score.verdict]}</span><span className="pk-s">{HOLD_WORDS[r.score.verdict]}</span></em></> : <i className="wh-flat">Too new</i>}</span>
    </button>
  );
});

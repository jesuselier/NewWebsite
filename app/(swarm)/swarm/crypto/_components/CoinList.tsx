"use client";

import { memo, useMemo, useRef } from "react";
import { coinsIn, EVERY_COIN, HOLD_WORDS, isCoinShow, KINDS, sortCoins, STANDS, type CoinRow, type CoinShow, type CoinSort, type CoinsView } from "@/lib/hub/coins";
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

/** Which coins: how they stand, what they are for, or both at once ("Holds" and "AI"). A second tap on one takes it off. Each
 * says how many there are with what else is picked. Without `rows`: as it stands while the page waits. */
export function Chips({ rows, show, onShow }: { rows?: readonly CoinRow[]; show: CoinShow; onShow: (next: CoinShow) => void }) {
  const chip = (key: string, label: string, on: boolean, next: CoinShow) => {
    const n = rows && coinsIn(rows, on ? show : next).length;
    return <button key={key} type="button" aria-pressed={on} disabled={n === 0 && !on} onClick={() => onShow(on ? { ...show, ...(show.kind === key ? { kind: null } : { stand: null }) } : next)}>{label}{n === undefined ? null : <> <i>{n}</i></>}</button>;
  };
  const every = !show.stand && !show.kind;
  return (
    <div className="gl-chips cy-chips" role="group" aria-label="Show">
      <button type="button" aria-pressed={every} onClick={() => onShow(EVERY_COIN)}>All{rows ? <> <i>{rows.length}</i></> : null}</button>
      {STANDS.map((k) => chip(k.key, k.label, show.stand === k.key, { ...show, stand: k.key }))}
      <s aria-hidden="true" />
      {KINDS.map((k) => chip(k.key, k.label, show.kind === k.key, { ...show, kind: k.key }))}
    </div>
  );
}

/** Every main coin, a line each: its price and changes, a month of candles, its momentum and its score. A tap opens it. */
export default function CoinList({ view, onOpen }: { view: CoinsView; onOpen: (s: string) => void }) {
  const [by, setBy] = useBack<CoinSort>("crypto-sort", "size", isSort);
  const [show, setShow] = useBack<CoinShow>("crypto-show", EVERY_COIN, isCoinShow);
  const [all, setAll] = useBack("crypto-all", false, isYesNo);
  const top = useRef<HTMLElement>(null);
  const price = useCoinPrice(view.at);
  const rows = useMemo(() => coinsIn(sortCoins(view.rows, by), show), [view.rows, by, show]);
  // twenty of all the coins are enough to start with; what was picked is there whole
  const short = !all && rows.length === view.rows.length && rows.length > FIRST;
  const pick = (next: CoinShow) => {
    setShow(() => next);
    // on a phone the filters stay on the screen: another list starts at its top
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: "start", behavior: "instant" });
  };
  return (
    <section ref={top} className="wh-card cy-coins" aria-labelledby="cy-coins">
      <div className="cy-head">
        <h2 id="cy-coins">Coins</h2>
        <Pick label="Which first" value={by} options={SORTS} onPick={(next) => setBy(() => next)} />
      </div>
      <Chips rows={view.rows} show={show} onShow={pick} />
      <div className="cy-cols" aria-hidden="true">
        <span>Coin</span><span>Price</span><span>24 hours</span><span>7 days</span><span>30 days</span><span>Past month</span><span>Momentum</span><span>Market cap</span><span>Trade or Hold</span>
      </div>
      <ul>
        {(short ? rows.slice(0, FIRST) : rows).map((r) => <li key={r.s}><Row r={r} px={price(r)} onOpen={onOpen} /></li>)}
      </ul>
      {rows.length ? null : <p className="wh-none" role="status">No coin fits that right now.</p>}
      {short ? <button type="button" className="btn-out cy-all" onClick={() => setAll(() => true)}>Show all {rows.length}</button> : null}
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

"use client";

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ON_TOP, SCORE_PARTS, VERDICTS, type BoardRow } from "@/lib/hub/holdScore";
import { useBack } from "../../_member/back";
import Logo from "./Logo";
import { Ahead, Meter, ToneKey } from "./Mark";
import { useSay } from "./say";
import { Under } from "./Named";
import { ScoreChip } from "./Score";
import Term from "./Term";
import { WalletLook, warmLook } from "../../_member/walletAsk";
import { warmNet } from "../../whales/_components/SubnetCard";

/** The page opens on this many, next to each other. */
const FIRST = 5;
/** Of every score, this many come in with the tap and the rest right behind them (Dec 30, 2026: all 139 at once kept a phone waiting
    for over a second). */
const NEXT = 20;
/** Column heads short enough for a row of ten; which end is the good one, so a first tap puts the best on top. */
const HEADS = { revenue: ["Revenue a year", -1], price: ["90-day price", -1], inflation: ["Inflation a year", 1], team: ["Team locked", -1], holders: ["Biggest whale sells", 1], posts: ["Social score", 1], code: ["Code updates", 1], flow: ["Token inflows", -1], pool: ["Liquidity a year", -1], removal: ["Removal risk", -1] } as const;
const COLS = SCORE_PARTS.map((p, i) => ({ i, key: p.key, head: HEADS[p.key][0], dir: HEADS[p.key][1] }));

/** A team that went silent on X is a red flag: its words are red too, and it never leads a column. */
const silent = (key: string, tone?: string): boolean => key === "posts" && tone === "risk";

type Col = (typeof COLS)[number];

/** How the board is set: the column it stands by (-1: the score) and which way, all of them or the first few, and the picked ones. */
type BoardSet = { by: { col: number; flip: boolean }; all: boolean; picks: readonly number[] };
const START: BoardSet = { by: { col: -1, flip: false }, all: false, picks: [] };
const isSet = (x: unknown): x is BoardSet => {
  const s = x as BoardSet | null;
  return typeof s?.all === "boolean" && (s.by?.col === -1 || COLS.some((c) => c.i === s.by?.col)) && typeof s.by.flip === "boolean" && Array.isArray(s.picks) && s.picks.every(Number.isInteger);
};

/** One subnet's score and answers. Drawn again only when something of its own changes, so a pick redraws one row. `tops`: the
    words that lead each column, `won`: whether its score leads. */
const Line = memo(function Line({ r, cols, base, taoUsd, tops, won, on, onPick, onLook }: { r: BoardRow; cols: readonly Col[]; base: string; taoUsd: number | null; tops: readonly (string | null)[] | null; won: boolean; on: boolean; onPick: (n: number) => void; /** The subnet's window, as on All subnets (Dec 30, 2026): its chart on the Terminal and its page are a tap from there. */ onLook: (n: number) => void }) {
  const { say } = useSay(taoUsd);
  return (
    <tr data-v={r.verdict} data-on={on || undefined}>
      <th scope="row">
        <a href={`${base}/${r.slug}`} onPointerDown={() => { warmLook(); warmNet(r.n); }} onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          onLook(r.n);
        }}>
          <Logo netuid={r.n} name={r.name} logo={r.logo} size={40} />
          <span><b>{r.name}</b><Under tag={r.tag}>SN{r.n}</Under></span>
        </a>
      </th>
      <td className="sb-s" data-won={won ? "yes" : undefined}>
        {won ? <Ahead /> : null}
        <ScoreChip score={r.score} verdict={r.verdict} />
        <span>{VERDICTS[r.verdict]}{r.why ? <em>{r.why}</em> : null}</span>
      </td>
      {cols.map((c) => {
        const cell = r.cells[c.i];
        const hot = silent(c.key, cell.tone);
        const top = !hot && !!tops && tops[c.i] !== null && cell.x !== null && say(cell.w) === tops[c.i];
        return (
          <td key={c.key} className="sb-c" data-won={top ? "yes" : undefined}>
            <span className="sb-l"><Term label={c.head}>{SCORE_PARTS[c.i].rule}</Term></span>
            <b data-hot={hot || undefined}>{top ? <Ahead /> : null}{say(cell.w)}</b>
            <Meter tone={cell.tone} level={cell.level} />
          </td>
        );
      })}
      <td className="sb-p">
        <button type="button" aria-pressed={on} onClick={() => onPick(r.n)}>
          <span className="sr-only">{on ? `Take ${r.name} out` : `Compare ${r.name}`}</span>
          <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d={on ? "M3.5 8.5 6.6 11.6 12.5 5" : "M8 3v10M3 8h10"} /></svg>
        </button>
      </td>
    </tr>
  );
});

/** The five best subnets next to each other, the winner of each column checked; behind them every score, and any few picked
    ones side by side. */
export default function ScoreBoard({ rows, base, taoUsd }: { rows: BoardRow[]; base: string; taoUsd: number | null }) {
  const { say } = useSay(taoUsd);
  // a column nobody has an answer in yet is not shown
  const cols = useMemo(() => COLS.filter((c) => !ON_TOP.includes(c.key) || rows.some((r) => r.cells[c.i].x !== null)), [rows]);
  const [{ by, all, picks }, put] = useBack("scores", START, isSet);
  const rest = useDeferredValue(all);
  const [only, setOnly] = useState(false);
  const [look, setLook] = useState<number | null>(null);
  const alone = only && picks.length > 1;
  const list = useMemo(() => {
    const hits = alone ? rows.filter((r) => picks.includes(r.n)) : rows;
    const c = COLS.find((x) => x.i === by.col);
    const dir = (c ? c.dir : -1) * (by.flip ? -1 : 1);
    const of = (r: BoardRow) => (c ? r.cells[c.i].x : r.score);
    return [...hits].sort((a, b) => {
      const [x, y] = [of(a), of(b)];
      if (x === null || y === null) return Number(x === null) - Number(y === null);
      return (x - y) * dir || b.score - a.score;
    });
  }, [rows, by, alone, picks]);
  const few = !all && !alone;
  // a high-risk subnet never stands in the top by score, however many points it has
  const shown = few ? (by.col === -1 && !by.flip ? list.filter((r) => r.verdict !== "high") : list).slice(0, FIRST) : alone || rest ? list : list.slice(0, NEXT);
  const beside = alone || few;
  // a few next to each other: in every column the best is lit up, unless they all read the same
  const best = (col: number): string | null => {
    if (!beside) return null;
    const c = COLS[col];
    const known = shown.filter((r) => r.cells[c.i].x !== null && !silent(c.key, r.cells[c.i].tone));
    const top = known.reduce<BoardRow | null>((m, r) => (m === null || (r.cells[c.i].x! - m.cells[c.i].x!) * c.dir < 0 ? r : m), null);
    const words = new Set(known.map((r) => say(r.cells[c.i].w)));
    return top && words.size > 1 ? say(top.cells[c.i].w) : null;
  };
  const tops = beside ? COLS.map((_, i) => best(i)) : null;
  const high = beside && new Set(shown.map((r) => r.score)).size > 1 ? Math.max(...shown.map((r) => r.score)) : null;
  const order = (col: number) => put((was) => ({ ...was, by: { col, flip: was.by.col === col ? !was.by.flip : false } }));
  const toggle = useCallback((n: number) => put((was) => ({ ...was, picks: was.picks.includes(n) ? was.picks.filter((x) => x !== n) : [...was.picks, n] })), [put]);
  const sorted = (col: number) => {
    if (by.col !== col) return undefined;
    const dir = (COLS.find((x) => x.i === col)?.dir ?? -1) * (by.flip ? -1 : 1);
    return dir > 0 ? "ascending" : "descending";
  };
  // picks from down the list stand at its top, which may be off the screen
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (alone && head.current && head.current.getBoundingClientRect().top < 80) head.current.scrollIntoView();
  }, [alone]);
  const pair = picks.length === 2 ? `${base}/${picks[0]}-vs-${picks[1]}` : null;
  return (
    <section className="sb" aria-labelledby="sb-h">
      <div className="sg-head">
        <h2 id="sb-h" ref={head}>{alone ? "Side by side" : few ? `${by.flip ? "Bottom" : "Top"} ${FIRST}` : "Every score"}</h2>
      </div>
      <div className="sb-sort">
        <label>
          <span>Best first by</span>
          <select value={by.col} onChange={(e) => { const col = Number(e.target.value); put((was) => ({ ...was, by: { col, flip: false } })); }}>
            <option value={-1}>Score</option>
            {cols.map((c) => <option key={c.key} value={c.i}>{c.head}</option>)}
          </select>
        </label>
      </div>
      <ToneKey />
      <table>
        <thead>
          <tr>
            <th scope="col">Subnet</th>
            <th scope="col" aria-sort={sorted(-1)}><button type="button" onClick={() => order(-1)}>Score</button></th>
            {cols.map((c) => (
              <th key={c.key} scope="col" aria-sort={sorted(c.i)}><button type="button" onClick={() => order(c.i)}>{c.head}</button></th>
            ))}
            <th scope="col"><span className="sr-only">Compare</span></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => <Line key={r.n} r={r} cols={cols} base={base} taoUsd={taoUsd} tops={tops} won={r.score === high} on={picks.includes(r.n)} onPick={toggle} onLook={setLook} />)}
        </tbody>
      </table>
      {few && list.length > FIRST ? (
        <button type="button" className="btn-out sg-all" onClick={() => put((was) => ({ ...was, all: true }))}>Show all {list.length}</button>
      ) : null}
      {picks.length ? (
        <div className="sb-bar" role="status">
          <b>{picks.length === 1 ? "1 picked. Add another." : `${picks.length} picked`}</b>
          {picks.length > 1 ? <button type="button" onClick={() => setOnly((x) => !x)}>{alone ? "Back" : "Compare"}</button> : null}
          {pair && alone ? <a href={pair}>Charts too</a> : null}
          <button type="button" className="sb-x" onClick={() => { put((was) => ({ ...was, picks: [] })); setOnly(false); }}>Clear</button>
        </div>
      ) : null}
      {look === null ? null : <WalletLook n={look} base={base} onClose={() => setLook(null)} />}
    </section>
  );
}

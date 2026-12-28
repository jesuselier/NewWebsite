"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SCORE_PARTS, VERDICTS, type BoardRow } from "@/lib/hub/holdScore";
import Logo from "./Logo";
import { Ahead, Meter, ToneKey } from "./Mark";
import { useSay } from "./say";
import { ScoreChip } from "./Score";

/** The page opens on this many, next to each other. */
const FIRST = 5;
/** Column heads short enough for a row of nine; which end is the good one, so a first tap puts the best on top. */
const HEADS = { revenue: ["Revenue a year", -1], price: ["90-day price", -1], inflation: ["Inflation a year", 1], team: ["Team locked", -1], holders: ["Biggest whale sells", 1], flow: ["Token inflows", -1], pool: ["Liquidity a year", -1], removal: ["Removal risk", -1] } as const;
const COLS = SCORE_PARTS.map((p, i) => ({ i, key: p.key, head: HEADS[p.key][0], dir: HEADS[p.key][1] }));
const ORDERS = [{ key: -1, label: "Score" }, ...COLS.map((c) => ({ key: c.i, label: c.head }))];

/** The five best subnets next to each other, the winner of each column checked; behind them every score, and any few picked
    ones side by side. */
export default function ScoreBoard({ rows, base, taoUsd }: { rows: BoardRow[]; base: string; taoUsd: number | null }) {
  const { say } = useSay(taoUsd);
  const [by, setBy] = useState<{ col: number; flip: boolean }>({ col: -1, flip: false });
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const [picks, setPicks] = useState<readonly number[]>([]);
  const [only, setOnly] = useState(false);
  const q = find.trim().toLowerCase().replace(/^(sn|subnet)\s*#?(?=\d)/, "");
  const alone = only && picks.length > 1;
  const list = useMemo(() => {
    const hits = alone ? rows.filter((r) => picks.includes(r.n)) : q ? rows.filter((r) => String(r.n) === q || r.name.toLowerCase().includes(q)) : rows;
    const c = COLS.find((x) => x.i === by.col);
    const dir = (c ? c.dir : -1) * (by.flip ? -1 : 1);
    const of = (r: BoardRow) => (c ? r.cells[c.i].x : r.score);
    return [...hits].sort((a, b) => {
      const [x, y] = [of(a), of(b)];
      if (x === null || y === null) return Number(x === null) - Number(y === null);
      return (x - y) * dir || b.score - a.score;
    });
  }, [rows, q, by, alone, picks]);
  const few = !all && !q && !alone;
  // a high-risk subnet never stands in the top by score, however many points it has
  const shown = few ? (by.col === -1 && !by.flip ? list.filter((r) => r.verdict !== "high") : list).slice(0, FIRST) : list;
  const beside = alone || few;
  // a few next to each other: in every column the best is lit up, unless they all read the same
  const best = (col: number): string | null => {
    if (!beside) return null;
    const c = COLS[col];
    const known = shown.filter((r) => r.cells[c.i].x !== null);
    const top = known.reduce<BoardRow | null>((m, r) => (m === null || (r.cells[c.i].x! - m.cells[c.i].x!) * c.dir < 0 ? r : m), null);
    const words = new Set(known.map((r) => say(r.cells[c.i].w)));
    return top && words.size > 1 ? say(top.cells[c.i].w) : null;
  };
  const tops = COLS.map((_, i) => best(i));
  const high = beside && new Set(shown.map((r) => r.score)).size > 1 ? Math.max(...shown.map((r) => r.score)) : null;
  const order = (col: number) => setBy((was) => ({ col, flip: was.col === col ? !was.flip : false }));
  const toggle = (n: number) => {
    setPicks((was) => (was.includes(n) ? was.filter((x) => x !== n) : [...was, n]));
  };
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
        <label className="sg-find">
          <span className="sr-only">Search by name or number</span>
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or number" autoComplete="off" spellCheck={false} />
        </label>
      </div>
      <div className="sb-sort">
        <label>
          <span>Best first by</span>
          <select value={by.col} onChange={(e) => setBy({ col: Number(e.target.value), flip: false })}>
            {ORDERS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
      </div>
      <ToneKey />
      {shown.length ? (
        <table>
          <thead>
            <tr>
              <th scope="col">Subnet</th>
              <th scope="col" aria-sort={sorted(-1)}><button type="button" onClick={() => order(-1)}>Score</button></th>
              {COLS.map((c) => (
                <th key={c.key} scope="col" aria-sort={sorted(c.i)}><button type="button" onClick={() => order(c.i)}>{c.head}</button></th>
              ))}
              <th scope="col"><span className="sr-only">Compare</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const on = picks.includes(r.n);
              return (
                <tr key={r.n} data-v={r.verdict} data-on={on || undefined}>
                  <th scope="row">
                    <a href={`${base}/${r.slug}`}>
                      <Logo netuid={r.n} name={r.name} logo={r.logo} size={40} />
                      <span><b>{r.name}</b><i>Subnet {r.n}</i></span>
                    </a>
                  </th>
                  <td className="sb-s" data-won={r.score === high ? "yes" : undefined}>
                    {r.score === high ? <Ahead /> : null}
                    <ScoreChip score={r.score} verdict={r.verdict} />
                    <span>{VERDICTS[r.verdict]}{r.why ? <em>{r.why}</em> : null}</span>
                  </td>
                  {COLS.map((c) => {
                    const cell = r.cells[c.i];
                    const top = tops[c.i] !== null && cell.x !== null && say(cell.w) === tops[c.i];
                    return (
                      <td key={c.key} className="sb-c" data-won={top ? "yes" : undefined}>
                        <span className="sb-l">{c.head}</span>
                        <b>{top ? <Ahead /> : null}{say(cell.w)}</b>
                        <Meter tone={cell.tone} level={cell.level} />
                      </td>
                    );
                  })}
                  <td className="sb-p">
                    <button type="button" aria-pressed={on} onClick={() => toggle(r.n)}>
                      <span className="sr-only">{on ? `Take ${r.name} out` : `Compare ${r.name}`}</span>
                      <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d={on ? "M3.5 8.5 6.6 11.6 12.5 5" : "M8 3v10M3 8h10"} /></svg>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="sg-none">No subnet matches &ldquo;{find.trim()}&rdquo;.</p>
      )}
      {few && list.length > FIRST ? (
        <button type="button" className="btn-out sg-all" onClick={() => setAll(true)}>Show all {list.length}</button>
      ) : null}
      {picks.length ? (
        <div className="sb-bar" role="status">
          <b>{picks.length === 1 ? "1 picked. Add another." : `${picks.length} picked`}</b>
          {picks.length > 1 ? <button type="button" onClick={() => setOnly((x) => !x)}>{alone ? "Back" : "Compare"}</button> : null}
          {pair && alone ? <a href={pair}>Charts too</a> : null}
          <button type="button" className="sb-x" onClick={() => { setPicks([]); setOnly(false); }}>Clear</button>
        </div>
      ) : null}
    </section>
  );
}

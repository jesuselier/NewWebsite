"use client";

import { signedPct } from "@/lib/hub/format";
import { aheadOf, barsOf, type Cell, type Moves, type Row } from "@/lib/hub/subnetCompare";
import { VERDICTS, type ScoreCard } from "@/lib/hub/holdScore";
import type { Opens } from "@/lib/hub/subnetView";
import Finder from "./Finder";
import Logo from "./Logo";
import { Ahead, Meter } from "./Mark";
import Pick from "./Pick";
import PriceNow from "./PriceNow";
import { useSay } from "./say";
import { Ring } from "./Score";
import Shape from "./Shape";
import Term from "./Term";
import { setUnit } from "./unit";

export type Side = {
  n: number;
  name: string;
  slug: string;
  logo: string | null;
  line: string | null;
  own: boolean;
  tag?: string;
  shape: { usd: string; tao: string };
  server: { tao: number | null; taoUsd: number | null; at: number };
  opens: { usd: Opens; tao: Opens };
  score: ScoreCard | null;
};
const UNITS = [
  { key: "usd", label: "Dollars" },
  { key: "tao", label: "TAO" },
] as const;

/** Two subnets side by side: a card each, then one row a question, the answer that is ahead lit up with a check mark. */
export default function Compare({ base, a, b, moves, size, know, taoUsd }: { base: string; a: Side; b: Side; moves: Moves; size: Row[]; know: Row[]; taoUsd: number | null }) {
  const { unit, say } = useSay(taoUsd);
  const change = (x: number | null): Cell | null => (x === null ? null : { w: [signedPct(x, 1)], x });
  const groups: { title: string; rows: Row[] }[] = [
    { title: "At a glance", rows: know },
    { title: "Price", rows: moves[unit].map((m) => ({ label: m.label, more: 1, signed: true, a: change(m.a), b: change(m.b) })) },
    { title: "Size", rows: size },
  ];
  const ahead = groups.flatMap((g) => g.rows.map((r) => aheadOf(r, say))).filter((x) => x !== null);
  const wins = { a: ahead.filter((x) => x === "a").length, b: ahead.filter((x) => x === "b").length };
  return (
    <>
      <div className="vs-top">
        <h1>
          {a.name} <i>vs</i> {b.name}
        </h1>
        {taoUsd !== null ? <Pick label="Prices in" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </div>
      <div className="vs-two">
        {([["a", a, b], ["b", b, a]] as const).map(([c, x, other]) => (
          <article key={c}>
            <header>
              <Logo netuid={x.n} name={x.name} logo={x.logo} size={48} eager />
              <div>
                <h2>{x.name}</h2>
                <p>Subnet {x.n}{x.tag ? <small>{x.tag}</small> : null}</p>
              </div>
            </header>
            <PriceNow netuid={x.n} server={x.server} opens={x.opens} />
            {x.score ? (
              <div className="vs-score">
                <Ring score={x.score.score} verdict={x.score.verdict} />
                <p>
                  <strong>{VERDICTS[x.score.verdict]}</strong>
                  {ahead.length ? <span data-on={wins[c] > wins[c === "a" ? "b" : "a"] || undefined}><Ahead quiet />Ahead in {wins[c]} of {ahead.length}</span> : null}
                </p>
              </div>
            ) : null}
            <div className="vs-shape">
              <Shape shape={x.shape[unit]} label={`${x.name}, 30 days of candles`} />
            </div>
            {x.line ? <p className={x.own ? "vs-line" : "vs-line theirs"}>{x.own ? x.line : <>&ldquo;{x.line}&rdquo;</>}</p> : null}
            <div className="vs-go">
              <a className="btn-out" href={`${base}/${x.slug}`}>See its page</a>
              <Finder base={base} keep={{ n: other.n, name: other.name, side: c === "a" ? "b" : "a" }} label="Change" />
            </div>
          </article>
        ))}
      </div>
      {groups.map((g) =>
        g.rows.length ? (
          <section key={g.title} className="vs-g" aria-label={g.title}>
            <h2>{g.title}</h2>
            <table>
              <thead className="sr-only">
                <tr><th scope="col">{a.name}</th><th scope="col">What</th><th scope="col">{b.name}</th></tr>
              </thead>
              <tbody>
                {g.rows.map((r) => {
                  const [pa, pb] = barsOf(r.a?.x ?? null, r.b?.x ?? null);
                  const won = aheadOf(r, say);
                  return (
                    <tr key={r.label}>
                      <Answer c="a" cell={r.a} part={pa} won={won} signed={r.signed} hot={r.hot} say={say} />
                      <th scope="row">{r.note ? <Term label={r.label}>{r.note}</Term> : r.label}</th>
                      <Answer c="b" cell={r.b} part={pb} won={won} signed={r.signed} hot={r.hot} say={say} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ) : null,
      )}
    </>
  );
}

function Answer({ c, cell, part, won, signed, hot, say }: { c: "a" | "b"; cell: Cell | null; part: number | null; won: "a" | "b" | null; signed?: boolean; hot?: boolean; say: (w: Cell["w"]) => string }) {
  const dir = signed && cell?.x ? (cell.x > 0 ? "up" : "dn") : undefined;
  return (
    <td data-c={c} data-won={won === null ? undefined : won === c ? "yes" : "no"} className={dir}>
      <b data-hot={(hot && cell?.tone === "risk") || undefined}>{won === c ? <Ahead /> : null}{cell ? say(cell.w) : "Not known"}</b>
      {cell?.level !== undefined ? <Meter tone={cell.tone} level={cell.level} /> : part === null ? null : <i aria-hidden="true" style={{ width: `${Math.max(part * 100, 1.5)}%` }} />}
    </td>
  );
}

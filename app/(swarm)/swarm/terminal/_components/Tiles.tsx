"use client";

import { useMemo, useState, type FormEvent } from "react";
import { usdPrice } from "@/lib/hub/format";
import { VERDICTS } from "@/lib/hub/holdScore";
import { bytesOf } from "@/lib/hub/myWallet";
import { withLive } from "@/lib/hub/subnetCandles";
import { amountText, priceText } from "@/lib/hub/subnetView";
import { withBars } from "@/lib/hub/taoPrice";
import { BACKS, MARKS, TILES, WATCH_COLS, changeOf, colOf, seasonOf, seasonWord, sortRows, type Back, type ColKey, type Live, type TermRow, type TermView, type TileState } from "@/lib/hub/terminal";
import { SPANS, shortWallet, type Move, type SpanKey, type WhaleView } from "@/lib/hub/whales";
import { useLiveMids } from "../../hub/_components/liveData";
import CandleView from "../../subnets/_components/CandleView";
import Pick from "../../subnets/_components/Pick";
import { ScoreChip } from "../../subnets/_components/Score";
import { Change, Net, TaoMark, usePrices } from "../../whales/_components/bits";
import Moves from "../../whales/_components/Moves";
import type { Look } from "../../whales/_components/Sheet";
import Tape from "../../whales/_components/Tape";
import WhaleList from "../../whales/_components/WhaleList";
import { Choose, Mark, Pct, Tick, Toned } from "./bits";
import { useChart, useNows } from "./live";
import { MonthsTile, TrendTile } from "./TaoTiles";
import { useWallet } from "./wallet";

export type Desk = {
  view: TermView;
  whales: WhaleView;
  base: string;
  narrow: boolean;
  /** Changes one tile's own choices. */
  set: (id: string, next: Partial<TileState>) => void;
  /** A subnet was tapped: the charts go to it, or its window opens where there is none. */
  focus: (n: number) => void;
  look: (l: Look) => void;
  /** Opens a tile's own window. */
  edit: (id: string) => void;
  /** The subnet the charts are on. */
  on: number | undefined;
};
type Props = { t: TileState; desk: Desk };

const rowOf = (desk: Desk, n: number | undefined): TermRow | null => desk.view.rows.find((r) => r.n === n) ?? null;
export const spanOf = (t: TileState): SpanKey => (t.back === "d7" ? "7d" : t.back === "d30" ? "30d" : "1d");
const SPAN_BACK: Record<SpanKey, Back> = { "1d": "d1", "7d": "d7", "30d": "d30" };
const backs = (keys: readonly Back[]) => BACKS.filter((b) => keys.includes(b.key));

/** What a tile is called, for its title bar and for who hears the page. */
export function titleOf(t: TileState, desk: Desk): string {
  const row = rowOf(desk, t.n);
  if (t.kind === "chart") return t.n ? (row?.name ?? `Subnet ${t.n}`) : "TAO";
  if (t.kind === "stats") return row?.name ?? "Pick a subnet";
  if (t.kind === "tape" && row) return `${row.name} trades`;
  if (t.kind === "moves" && row) return `${row.name} whales`;
  return TILES[t.kind].name;
}

/** The title bar's words and its one choice. */
export function TileHead({ t, desk }: Props) {
  const title = titleOf(t, desk);
  if (t.kind === "chart" || t.kind === "stats") return <PriceHead t={t} desk={desk} title={title} />;
  const back = t.back ?? (t.kind === "teams" ? "d7" : "d1");
  const pick = (key: Back) => desk.set(t.id, { back: key });
  return (
    <>
      <h2>{title}</h2>
      {t.kind === "movers" ? <Choose label="How far back" value={back} options={backs(["h1", "d1", "d7", "d30", "d90"])} onPick={pick} /> : null}
      {t.kind === "moves" || t.kind === "whales" || t.kind === "teams" ? <Choose label="How far back" value={t.kind === "teams" && !t.back ? "7d" : spanOf(t)} options={SPANS} onPick={(k) => pick(SPAN_BACK[k])} /> : null}
    </>
  );
}

function PriceHead({ t, desk, title }: Props & { title: string }) {
  const row = rowOf(desk, t.n);
  const { live, usd, unit, at } = useNows(desk.view);
  const now = row ? live(row) : null;
  const tao = !t.n;
  const px = tao ? usd : now?.px === undefined || now.px === null ? null : unit === "usd" ? now.px * (usd ?? 0) : now.px;
  const was = desk.view.taoWas[0];
  const by = tao ? (usd !== null && was ? usd / was - 1 : null) : row && now ? changeOf(row, "d1", { ...now, at }, desk.view) : null;
  return (
    <h2>
      <button type="button" className="tm-name" onClick={() => desk.edit(t.id)}>
        <Mark row={row} size={28} />
        <span>{title}</span>
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span className="sr-only">, change</span>
      </button>
      {px !== null ? <span className="tm-px"><Tick value={px}>{tao || unit === "usd" ? usdPrice(px) : priceText(px, "tao")}</Tick> <Pct by={by} /></span> : null}
    </h2>
  );
}

export function TileBody({ t, desk }: Props) {
  const { view, whales, narrow } = desk;
  if (t.kind === "chart") return <ChartTile t={t} desk={desk} />;
  if (t.kind === "list") return <ListTile t={t} desk={desk} />;
  if (t.kind === "stats") return <StatsTile t={t} desk={desk} />;
  if (t.kind === "movers") return <MoversTile t={t} desk={desk} />;
  if (t.kind === "tape") return <Tape view={whales} only={t.n} rows={narrow ? 8 : 60} onNet={desk.focus} />;
  if (t.kind === "moves") return <Moves view={whales} span={spanOf(t)} only={t.n} rows={narrow ? 6 : 40} onMove={(m: Move) => desk.look(whales.whales.some((x) => x.w === m[0]) ? { w: m[0] } : { w: m[0], n: m[1] > 0 ? m[1] : undefined })} />;
  if (t.kind === "whales") return <WhaleList view={whales} span={spanOf(t)} rows={narrow ? 6 : 40} search={false} onWhale={(w) => desk.look({ w })} />;
  if (t.kind === "teams") return <TeamsTile t={t} desk={desk} />;
  if (t.kind === "wallet") return <WalletTile t={t} desk={desk} />;
  if (t.kind === "trend") return <TrendTile view={view} />;
  if (t.kind === "months") return <MonthsTile view={view} tall={narrow} />;
  return <SeasonTile desk={desk} />;
}

// ---------- a chart

function ChartTile({ t, desk }: Props) {
  const n = t.n ?? 0;
  const data = useChart(n);
  const row = rowOf(desk, n);
  const { live, usd, unit: chosen, at } = useNows(desk.view);
  const unit = n === 0 ? "usd" : chosen;
  const ranges = typeof data === "object" ? data.ranges : [];
  const range = ranges.some((r) => r.key === t.range) ? t.range! : ranges.some((r) => r.key === "7d") ? "7d" : (ranges[0]?.key ?? "7d");
  const spec = ranges.find((r) => r.key === range);
  const now = row ? live(row).px : null;
  const price = n === 0 ? usd : now === null ? null : unit === "usd" ? (usd === null ? null : now * usd) : now;
  const mids = useLiveMids();
  const bars = n === 0 ? mids?.tao : null;
  const set = typeof data === "object" ? (unit === "usd" ? data.usd : data.tao) : null;
  const candles = useMemo(() => (set && spec ? withLive(withBars(set[range] ?? null, spec.step, bars), spec.step, at, price) : null), [set, spec, range, bars, at, price]);
  if (data === "wait") return <p className="tm-note tm-soon">Reading the prices</p>;
  if (data === "failed") return <p className="tm-note">The prices didn&rsquo;t load. They are asked for again in a minute.</p>;
  if (!ranges.length) return <p className="tm-note">Too new for a chart. It needs a few more hours of prices.</p>;
  return (
    <CandleView
      key={`${n}${unit}`}
      name={titleOf(t, desk)}
      ranges={ranges}
      range={range}
      onRange={(key) => desk.set(t.id, { range: key })}
      candles={candles}
      open={(unit === "usd" ? data.opens.usd : data.opens.tao)[range] ?? null}
      p={(v) => priceText(v, unit, true)}
      full={(v) => priceText(v, unit)}
      amount={(v) => amountText(v, unit)}
    />
  );
}

// ---------- the watchlist

function Cell({ r, col, now, view }: { r: TermRow; col: ColKey; now: Live; view: TermView }) {
  const { kind } = colOf(col);
  const { px, usd, unit } = now;
  const amount = (tao: number) => amountText(unit === "usd" ? tao * usd! : tao, unit).replace(" TAO", "");
  if (kind === "price") {
    const v = px === null ? null : unit === "usd" ? px * usd! : px;
    return v === null ? <i className="tm-none">None</i> : <Tick value={v}>{priceText(v, unit, true)}</Tick>;
  }
  if (kind === "change") return <Pct by={changeOf(r, col as Back, now, view)} />;
  if (kind === "score") return r.score === null || !r.verdict ? <i className="tm-none">None</i> : <ScoreChip score={r.score} verdict={r.verdict} />;
  if (kind === "mark") {
    const m = r.marks?.[MARKS.indexOf(col as (typeof MARKS)[number])];
    return m ? <Toned tone={m.tone}>{m.text}</Toned> : <i className="tm-none">Not known</i>;
  }
  const tao = col === "cap" ? (r.cap !== null && r.px && px !== null ? (r.cap * px) / r.px : r.cap) : r[col as "vol" | "in1" | "in7"];
  if (tao === null) return <i className="tm-none">Not known</i>;
  if (kind === "signed") return <b className={tao >= 0 ? "up" : "dn"}>{tao >= 0 ? "+" : "-"}{amount(Math.abs(tao))}</b>;
  return <>{amount(tao)}</>;
}

function ListTile({ t, desk }: Props) {
  const { view, narrow } = desk;
  const { live } = useNows(view);
  const [open, setOpen] = useState(false);
  const cols = t.cols ?? WATCH_COLS;
  const rows = useMemo(() => (t.ns ? t.ns.flatMap((n) => view.rows.find((r) => r.n === n) ?? []) : view.rows), [t.ns, view.rows]);
  const sorted = t.sort ? sortRows(rows, t.sort, t.up === true, live, view) : rows;
  const shown = narrow && !open ? sorted.slice(0, 8) : sorted;
  // the first tap puts the most on top, the second the least, the third the list's own order
  const order = (key: ColKey) => desk.set(t.id, t.sort !== key ? { sort: key, up: undefined } : t.up ? { sort: undefined, up: undefined } : { up: true });
  return (
    <>
      <div className="tm-scroll">
        <table className="tm-table">
          <thead>
            <tr>
              <th scope="col">Subnet</th>
              {cols.map((c) => (
                <th key={c} scope="col" aria-sort={t.sort === c ? (t.up ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => order(c)}>{colOf(c).short}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.n} aria-current={desk.on === r.n || undefined} onClick={() => desk.focus(r.n)}>
                <th scope="row"><button type="button"><Mark row={r} size={28} /><b>{r.name}</b></button></th>
                {cols.map((c) => <td key={c}><Cell r={r} col={c} now={live(r)} view={view} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length < sorted.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {sorted.length}</button> : null}
    </>
  );
}

// ---------- one subnet's numbers

const STAT_COLS: readonly ColKey[] = ["h1", "d7", "d30", "cap", "vol", "in1", "revenue", "inflation", "team", "holders", "pool", "removal"];
function StatsTile({ t, desk }: Props) {
  const { view, base } = desk;
  const { live } = useNows(view);
  const row = rowOf(desk, t.n);
  if (!row) return <p className="tm-note">Pick a subnet at the top of this tile.</p>;
  const now = live(row);
  return (
    <div className="tm-stats">
      {row.score !== null && row.verdict ? (
        <p className="tm-score" data-v={row.verdict}><b>{row.score}</b><span>{VERDICTS[row.verdict]}<i>Trade or hold score</i></span><a href={`${base}/${row.slug}`}>Open page</a></p>
      ) : <p className="tm-score"><span>No score yet</span><a href={`${base}/${row.slug}`}>Open page</a></p>}
      <dl>
        {STAT_COLS.map((c) => <div key={c}><dt>{colOf(c).label}</dt><dd><Cell r={row} col={c} now={now} view={view} /></dd></div>)}
      </dl>
    </div>
  );
}

// ---------- the biggest gains and falls

const WAYS = [
  { key: "up", label: "Up" },
  { key: "dn", label: "Down" },
] as const;
function MoversTile({ t, desk }: Props) {
  const { view, narrow } = desk;
  const { live } = useNows(view);
  const [way, setWay] = useState<"up" | "dn">("up");
  const back = t.back ?? "d1";
  const all = view.rows.flatMap((r) => {
    const by = changeOf(r, back, live(r), view);
    return by === null || Math.abs(by) < 0.0005 || by > 0 !== (way === "up") ? [] : [{ r, by }];
  });
  all.sort((a, b) => Math.abs(b.by) - Math.abs(a.by));
  const most = Math.abs(all[0]?.by ?? 1);
  return (
    <>
      <div className="wh-bar"><Pick label="Which way" value={way} options={WAYS} onPick={setWay} /><p className="tm-count">{all.length} of {view.rows.length} subnets</p></div>
      <ul className="tm-rows">
        {all.slice(0, narrow ? 8 : 40).map(({ r, by }) => (
          <li key={r.n}>
            <button type="button" onClick={() => desk.focus(r.n)}>
              <Mark row={r} size={28} />
              <b>{r.name}</b>
              <Pct by={by} />
              <span className="tm-bar" aria-hidden="true"><i className={way} style={{ width: `${Math.max(1, (Math.abs(by) / most) * 100)}%` }} /></span>
            </button>
          </li>
        ))}
      </ul>
      {all.length ? null : <p className="tm-note">{back === "h1" ? "The last hour is being read. It shows here in a few minutes." : "None over this time."}</p>}
    </>
  );
}

// ---------- the teams

const TEAM_WAYS = [
  { key: "out", label: "Moved out" },
  { key: "in", label: "Grew" },
] as const;
/** What each subnet's team did with its own token. Out of its wallets is not always sold, so the page says "moved". */
export function TeamList({ view, span, rows, onNet }: { view: WhaleView; span: SpanKey; rows: number; onNet: (n: number) => void }) {
  const { price, amount } = usePrices(view);
  const [way, setWay] = useState<"out" | "in">("out");
  const [open, setOpen] = useState(false);
  const i = SPANS.findIndex((s) => s.key === span) + 2;
  const known = view.team.filter((x) => x[i] !== null);
  const all = known.flatMap((x) => {
    const [n, held] = x;
    const by = x[i] as number;
    const was = held - by;
    // rewards come in all day, and a swap of a few coins is no news
    const real = Math.abs(by * price(n)) >= 5 && Math.abs(by) >= was * 0.005;
    return real && by < 0 === (way === "out") ? [{ n, by, part: was > 0 ? by / was : null }] : [];
  });
  all.sort((a, b) => Math.abs(b.by) * price(b.n) - Math.abs(a.by) * price(a.n));
  const shown = open ? all : all.slice(0, rows);
  return (
    <>
      <div className="wh-bar"><Pick label="Which teams" value={way} options={TEAM_WAYS} onPick={setWay} /><p className="tm-count">{all.length} of {known.length} teams</p></div>
      <ul className="tm-rows">
        {shown.map(({ n, by, part }) => (
          <li key={n}>
            <button type="button" onClick={() => onNet(n)}>
              <Net n={n} nets={view.nets} size={28} />
              <span className="tm-by"><Change tao={by * price(n)} amount={amount} />{part === null ? null : <i>{Math.abs(part) >= 0.995 && part < 0 ? "All of it" : `${Math.abs(part * 100).toFixed(Math.abs(part) < 0.1 ? 1 : 0)}% of its tokens`}</i>}</span>
            </button>
          </li>
        ))}
      </ul>
      {all.length ? null : <p className="tm-note">{known.length ? "None over this time." : "That day could not be read from the chain. Please try again later."}</p>}
      {all.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {all.length}</button> : null}
    </>
  );
}
const TeamsTile = ({ t, desk }: Props) => <TeamList view={desk.whales} span={t.back ? spanOf(t) : "7d"} rows={desk.narrow ? 8 : 200} onNet={(n) => desk.look({ n })} />;

// ---------- a wallet

function WalletTile({ t, desk }: Props) {
  const { view } = desk;
  const { live, usd, unit } = useNows(view);
  const held = useWallet(t.addr);
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState(false);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!bytesOf(text)) setWrong(true);
    else {
      desk.set(t.id, { addr: text.trim() });
      setText("");
    }
  };
  if (!t.addr)
    return (
      <form className="tm-ask" onSubmit={save}>
        <label>
          <span>Bittensor address</span>
          <input value={text} onChange={(e) => { setText(e.target.value); setWrong(false); }} placeholder="5..." autoComplete="off" autoCapitalize="off" spellCheck={false} aria-invalid={wrong || undefined} />
        </label>
        <button type="submit" className="btn-out">Show wallet</button>
        <p>{wrong ? "That is not a Bittensor address. It starts with a 5 and has 48 characters." : "The public address only. It stays in this browser."}</p>
      </form>
    );
  if (held === "wait" || held === null) return <p className="tm-note">Reading the wallet</p>;
  const clear = <button type="button" className="tm-link" onClick={() => desk.set(t.id, { addr: undefined })}>Change wallet</button>;
  if (held === "failed") return <><p className="tm-note">The chain didn&rsquo;t answer. It is asked again in two minutes.</p>{clear}</>;
  const taoWas = view.taoWas[0];
  const staked = held.stakes.find((s) => s[0] === 0)?.[1] ?? 0;
  // each holding's worth now and, at what is held now, a day ago; in TAO, then in the chosen unit
  const rows = [
    ...(held.free + staked >= 0.01 ? [{ n: 0, name: "TAO", row: null, now: held.free + staked, was: held.free + staked as number | null }] : []),
    ...held.stakes.flatMap(([n, tokens]) => {
      const row = view.rows.find((r) => r.n === n);
      const px = row ? live(row).px : null;
      if (n === 0 || !row || px === null || tokens * px < 0.01) return [];
      const open = row.was.tao[0];
      return [{ n, name: row.name, row, now: tokens * px, was: open === null ? null : tokens * open }];
    }),
  ].sort((a, b) => b.now - a.now);
  const total = rows.reduce((s, r) => s + r.now, 0);
  const inUnit = (tao: number, rate: number | null) => (unit === "usd" ? tao * (rate ?? usd ?? 0) : tao);
  const change = (list: typeof rows) => {
    const known = list.filter((r) => r.was !== null);
    const was = known.reduce((s, r) => s + inUnit(r.was!, taoWas), 0);
    return was > 0 && (unit === "tao" || taoWas !== null) ? known.reduce((s, r) => s + inUnit(r.now, usd), 0) / was - 1 : null;
  };
  const amount = (tao: number) => (unit === "usd" ? usdPrice(tao * usd!) : amountText(tao, "tao"));
  return (
    <div className="tm-wallet">
      <p className="tm-worth"><b>{amount(total)}</b><span><Pct by={change(rows)} none="" /><i>24 hours</i></span></p>
      <p className="tm-addr"><span>{shortWallet(t.addr)}</span>{clear}</p>
      {rows.length ? (
        <ul className="tm-rows">
          {rows.map((r) => {
            const inside = <>{r.row ? <Mark row={r.row} size={28} /> : <TaoMark size={28} />}<b>{r.name}</b><strong>{amount(r.now)}</strong><Pct by={change([r])} /></>;
            return <li key={r.n}>{r.n ? <button type="button" onClick={() => desk.focus(r.n)}>{inside}</button> : <div>{inside}</div>}</li>;
          })}
        </ul>
      ) : <p className="tm-note">Nothing in this wallet yet.</p>}
    </div>
  );
}

// ---------- subnets against TAO

const SEASONS = [
  { back: "d90", label: "90 days" },
  { back: "d30", label: "30 days" },
  { back: "d7", label: "7 days" },
] as const;
function SeasonTile({ desk }: { desk: Desk }) {
  const { live } = useNows(desk.view);
  const all = SEASONS.map((s) => ({ ...s, ...seasonOf(desk.view.rows, s.back, (r) => live(r).px) })).filter((s) => s.of > 0);
  if (!all.length) return <p className="tm-note">Not known.</p>;
  const [head] = all;
  return (
    <div className="tm-season">
      <p><b>{Math.round((head.beat / head.of) * 100)}%</b><span>{seasonWord(head.beat / head.of)}<i>{head.beat} of {head.of} subnets beat TAO in {head.label}</i></span></p>
      <dl>
        {all.map((s) => (
          <div key={s.back}><dt>{s.label}</dt><dd aria-hidden="true"><i style={{ width: `${(s.beat / s.of) * 100}%` }} /></dd><dd>{Math.round((s.beat / s.of) * 100)}%</dd></div>
        ))}
      </dl>
    </div>
  );
}

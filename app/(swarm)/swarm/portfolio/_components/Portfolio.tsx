"use client";

import { useMemo, useState } from "react";
import { BAG_RANGES, addUp, bestWorst, gridOf, heldAt, newsOf, priceFrom, worthOver, type BagRange, type Reading, type Worth } from "@/lib/hub/bags";
import { num, usdAmount, usdPrice, utcClock, utcDay } from "@/lib/hub/format";
import type { TermRow, TermView } from "@/lib/hub/terminal";
import type { TrendPage } from "@/lib/hub/trendPage";
import { MOVE_USD, type WhaleView } from "@/lib/hub/whales";
import { useDesk } from "../../_member/useDesk";
import Waiting from "../../_member/Waiting";
import Window from "../../_member/Window";
import Pick from "../../subnets/_components/Pick";
import Named from "../../subnets/_components/Named";
import { ScoreChip } from "../../subnets/_components/Score";
import { setUnit } from "../../subnets/_components/unit";
import { Mark, Pct, Tick } from "../../terminal/_components/bits";
import { useCharts, useNows } from "../../terminal/_components/live";
import { useReady } from "../../terminal/_components/store";
import Safe from "../../terminal/_components/Safe";
import { useTrend } from "../../trending/_components/useTrend";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import { warmNet } from "../../whales/_components/SubnetCard";
import Bell from "./Bell";
import News from "./News";
import { useHeldNow, usePast } from "./past";
import { toggleHidden, useHidden, useOwn, useWallets } from "./store";
import Wallets, { AddWallet } from "./Wallets";
import WorthChart from "./WorthChart";

const UNITS = [
  { key: "usd", label: "USD" },
  { key: "tao", label: "TAO" },
] as const;
const DAY = 86_400_000;
const NO_TREND: TrendPage = { at: 0, taoUsd: null, taoHour: [], readAt: 0, rows: [], moves: [], fresh: [], shut: [] };
type Desk = { view: TermView; whales: WhaleView };

/** The members' own coins (Jesus, Dec 28, 2026: "We should have a portfolio tab to track your wallet performance. U can make it the first thing people see on swarm"). */
export default function Portfolio({ base }: { base: string }) {
  const { data, failed } = useDesk<Desk>("terminal");
  const ready = useReady();
  const any = useWallets().length + useOwn().length > 0;
  const [open, setOpen] = useState<"all" | "hand" | null>(null);
  if (!ready) return <Waiting failed={false} tall={[512, 512]} />;
  return (
    <>
      {!any ? (
        <section className="pf-first">
          <h2>Add your wallet</h2>
          <AddWallet first />
          <button type="button" className="btn-out pf-hand" onClick={() => setOpen("hand")}>Add coins by hand</button>
        </section>
      ) : data ? <Bags view={data.view} whales={data.whales} base={base} onEdit={() => setOpen("all")} /> : <Waiting failed={failed} tall={[512, 512]} />}
      <Window open={open !== null} label="What you hold" at="mine" onClose={() => setOpen(null)}>
        <Wallets rows={data?.view.rows ?? null} by={open === "hand"} />
      </Window>
    </>
  );
}

const readingsOf = (past: readonly Reading[] | undefined, is: Reading | undefined): Reading[] => (is ? [...(past ?? []).filter((r) => r.t < is.t), is] : []);

function Bags({ view, whales, base, onEdit }: Desk & { base: string; onEdit: () => void }) {
  const wallets = useWallets();
  const own = useOwn();
  const hide = useHidden();
  const { live, usd, unit, at: priced } = useNows(view);
  const { now: heldNow, failed: lost } = useHeldNow(wallets);
  const [range, setRange] = useState<BagRange>("7d");
  const [at, setAt] = useState<number | null>(null);
  const [look, setLook] = useState<Look | null>(null);
  const spec = BAG_RANGES.find((r) => r.key === range)!;
  const byN = useMemo(() => new Map(view.rows.map((r) => [r.n, r])), [view]);
  /** A token's price now, in TAO. */
  const px = (n: number): number | null => (n === 0 ? 1 : byN.has(n) ? live(byN.get(n)!).px : null);
  const past = usePast(wallets, heldNow, range, (n) => px(n) ?? 0);

  // a minute's steps: the prices come every few seconds, and the past does not change with them
  const now = Math.floor(Math.max(priced, ...wallets.map((w) => heldNow.get(w)?.t ?? 0)) / 60_000) * 60_000;
  const { grid, held } = useMemo(() => {
    const grid = gridOf(now - spec.span, now, spec.step);
    const lines = wallets.map((w) => readingsOf(past.failed ? [] : past.by[w], heldNow.get(w)));
    return { grid, held: grid.map((t) => addUp([...lines.map((l) => heldAt(l, t)), own])) };
  }, [now, spec, wallets, past, heldNow, own]);
  const is = held[held.length - 1];
  const ns = [...new Set(held.flatMap((h) => [...h.keys()]))].filter((n) => n === 0 || byN.has(n)).sort((a, b) => a - b);
  const charts = useCharts([...new Set([0, ...ns])].slice(0, 60));

  const rate = unit === "usd" ? usd! : 1;
  const candles = (n: number) => {
    const c = charts.get(n);
    return n === 0 && unit === "tao" ? null : (unit === "usd" ? c?.usd : c?.tao)?.[range];
  };
  const prices = new Map(ns.map((n) => {
    const list = candles(n);
    const opened = (unit === "usd" ? charts.get(n)?.opens.usd : charts.get(n)?.opens.tao)?.[range];
    const last = px(n);
    return [n, grid.map((t, i) => (n === 0 && unit === "tao" ? 1 : i === grid.length - 1 ? (last === null ? null : last * rate) : i === 0 && opened ? opened : list ? priceFrom(list, spec.step, t) : null))];
  }));
  const loaded = ns.every((n) => (n === 0 && unit === "tao") || charts.has(n));
  const w: Worth = worthOver(grid, held, (n, i) => prices.get(n)?.[i] ?? null);
  const total = w.worth[w.worth.length - 1];
  const drawn = loaded && past.busy === null && (total > 0 || w.worth.some((v) => v > 0));

  const money = (x: number, exact = false): string => (hide ? "\u2022\u2022\u2022\u2022\u2022" : unit === "usd" ? (exact || Math.abs(x) < 100_000 ? `$${num(x, Math.abs(x) < 1_000 ? 2 : 0)}` : usdAmount(x)) : `${num(x, Math.abs(x) < 1 ? 3 : Math.abs(x) < 100 ? 2 : 0)} TAO`);
  const least = unit === "usd" ? 0.005 : 0.0005;
  const signed = (x: number): string => `${x >= least ? "+" : x <= -least ? "-" : ""}${money(Math.abs(x))}`;
  const shown = at === null ? null : { worth: w.worth[at], made: w.made[at], t: grid[at] };
  const ends = drawn ? bestWorst(grid, w.made, range === "1d" ? DAY / 24 : DAY) : null;
  const dayOf = (t: number) => (range === "1d" ? utcClock(t) : utcDay(t));

  // each holding now, and what was sold on the way when it made or lost something
  const rows = ns.map((n) => {
    const tokens = is.get(n) ?? 0;
    return { n, row: byN.get(n) ?? null, tokens, worth: tokens * (px(n) ?? 0) * rate, ...(w.each.get(n) ?? { gain: 0, by: null }) };
  }).filter((r) => r.worth >= 0.01 * (unit === "usd" ? 1 : 0.005) || (r.tokens === 0 && Math.abs(r.gain) > total * 0.001)).sort((a, b) => b.worth - a.worth || b.gain - a.gain);

  const waiting = wallets.some((x) => !heldNow.has(x));
  if (waiting && !own.length) return lost ? <p className="wh-none">The chain didn&rsquo;t answer. It is asked again in two minutes.</p> : <Waiting failed={false} tall={[512, 512]} />;
  const words = `${money(shown?.worth ?? total)}${shown ? `, ${utcDay(shown.t)}, ${utcClock(shown.t)}` : ""}`;
  return (
    <div className="pf">
      <div className="pf-tools">
        <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} />
        <span>
          <button type="button" className="pf-eye" aria-pressed={hide} onClick={toggleHidden}><span className="sr-only">Hide the amounts</span><Eye off={hide} /></button>
          <button type="button" className="btn-out" onClick={onEdit}>{wallets.length ? `${wallets.length} wallet${wallets.length > 1 ? "s" : ""}` : "What I hold"}</button>
        </span>
      </div>
      <div className="pf-two">
        <section className="wh-card pf-worth" aria-label="Your portfolio">
          <p className="pf-total"><Tick value={shown ? null : total}>{money(shown?.worth ?? total, true)}</Tick></p>
          <p className="pf-by">
            {shown ? <><b className={shown.made >= 0 ? "up" : "dn"}>{signed(shown.made)}</b><i>{utcDay(shown.t)}, {utcClock(shown.t)}</i></>
              : drawn ? <><b className={w.gain >= 0 ? "up" : "dn"}>{signed(w.gain)}</b><Pct by={w.by} none="" /><i>{spec.label}</i></> : <i>&nbsp;</i>}
          </p>
          {drawn ? <WorthChart grid={grid} worth={w.worth} up={w.gain >= 0} at={at} onAt={setAt} words={words} /> : (
            <div className="pf-read"><p role="status">{past.busy === null ? "Reading the prices" : "Reading your wallet\u2019s past"}</p><i><u style={{ width: `${Math.round((past.busy ?? 0.9) * 100)}%` }} /></i></div>
          )}
          <Pick wide label="Range" value={range} options={BAG_RANGES} onPick={(k) => { setAt(null); setRange(k); }} />
          {drawn ? (
            <dl className="wh-nums">
              {ends ? <><div><dt>Best {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.best.by >= 0 ? "up" : "dn"}>{signed(ends.best.by)}</b><small>{dayOf(ends.best.t)}</small></dd></div>
              <div><dt>Worst {range === "1d" ? "hour" : "day"}</dt><dd><b className={ends.worst.by >= 0 ? "up" : "dn"}>{signed(ends.worst.by)}</b><small>{dayOf(ends.worst.t)}</small></dd></div></> : null}
              <div><dt>Highest</dt><dd>{money(Math.max(...w.worth))}<small>{dayOf(grid[w.worth.indexOf(Math.max(...w.worth))])}</small></dd></div>
              {wallets.length ? <div><dt>Moved in or out</dt><dd>{signed(w.moved)}<small>With staking rewards</small></dd></div> : null}
            </dl>
          ) : null}
          {past.failed ? <p className="pf-note">Your wallet&rsquo;s past didn&rsquo;t load, so this is what you hold now at past prices.</p> : null}
        </section>
        <Safe><Alerts view={view} whales={whales} ns={rows.filter((r) => r.tokens > 0).map((r) => r.n)} usd={usd} now={now} onLook={setLook} /></Safe>
      </div>
      <section className="wh-card wh-big pf-hold" aria-labelledby="pf-hold-t">
        <h2 id="pf-hold-t">Holdings</h2>
        {rows.length ? (
          <>
            <div className="pf-cols" aria-hidden="true"><span>Coin</span><span>Price</span><span>Share</span><span>Score</span><span>{spec.label}</span><span>Worth</span></div>
            <ul>{rows.map((r) => <Row key={r.n} r={r} price={(px(r.n) ?? 0) * rate} unit={unit} total={total} money={money} signed={signed} hide={hide} onLook={setLook} />)}</ul>
          </>
        ) : <p className="wh-none">Nothing in this wallet yet.</p>}
      </section>
      <Sheet view={whales} rows={view.rows} look={look} base={base} onLook={setLook} />
    </div>
  );
}

type RowOf = { n: number; row: TermRow | null; tokens: number; worth: number; gain: number; by: number | null };
function Row({ r, price, unit, total, money, signed, hide, onLook }: { r: RowOf; price: number; unit: "usd" | "tao"; total: number; money: (x: number) => string; signed: (x: number) => string; hide: boolean; onLook: (look: Look) => void }) {
  const part = total > 0 ? r.worth / total : 0;
  const inside = (
    <>
      <Mark row={r.row} size={40} />
      <span className="pf-name"><Named name={r.row?.name ?? "TAO"} tag={r.row?.tag} /><i>{r.tokens ? (hide ? "\u2022\u2022\u2022\u2022\u2022" : `${num(r.tokens, r.tokens < 100 ? 2 : 0)} tokens`) : "Sold"}</i></span>
      <span className="pf-px">{unit === "usd" ? usdPrice(price) : num(price, 4)}</span>
      <span className="pf-part"><i><u style={{ width: `${Math.max(1, part * 100)}%` }} /></i>{part > 0 && part < 0.01 ? "Under 1%" : `${Math.round(part * 100)}%`}</span>
      <span className="pf-score">{r.row?.score != null && r.row.verdict ? <ScoreChip score={r.row.score} verdict={r.row.verdict} /> : null}</span>
      <span className="pf-gain"><b className={/^[+]/.test(signed(r.gain)) ? "up" : /^-/.test(signed(r.gain)) ? "dn" : "tm-flat"}>{signed(r.gain)}</b><Pct by={r.by} none="" /></span>
      <strong>{r.tokens ? money(r.worth) : ""}</strong>
    </>
  );
  return <li>{r.n ? <button type="button" onPointerDown={() => warmNet(r.n)} onClick={() => onLook({ n: r.n })}>{inside}</button> : <div>{inside}</div>}</li>;
}

/** What happened to them lately. Its own part: the moves come with an answer of their own. */
function Alerts({ view, whales, ns, usd, now, onLook }: Desk & { ns: readonly number[]; usd: number | null; now: number; onLook: (look: Look) => void }) {
  const { data } = useDesk<TrendPage>("trending");
  // the bell is beside the list, which starts over when the moves come: its window stays open
  return (
    <div className="pf-side">
      <Bell ns={ns} />
      <AlertsOf key={data ? "on" : "off"} page={data ?? NO_TREND} view={view} whales={whales} ns={ns} usd={usd} now={now} onLook={onLook} />
    </div>
  );
}
function AlertsOf({ page, view, whales, ns, usd, now, onLook }: Desk & { page: TrendPage; ns: readonly number[]; usd: number | null; now: number; onLook: (look: Look) => void }) {
  const { moves } = useTrend(page);
  const { live } = useNows(view);
  const news = newsOf({
    ns: new Set(ns),
    rows: view.rows.map((r) => { const p = live(r).px; return { r, usd: p === null || usd === null ? null : p * usd }; }),
    moves,
    whales: (whales.moves["1d"] ?? []).map((move) => ({ move, usd: move[2] * (whales.price[move[1]] ?? 0) * (whales.taoUsd ?? 0) })).filter((x) => Math.abs(x.usd) >= MOVE_USD),
    who: whales.who,
    tao: { now: usd, was: view.taoWas[0] },
    now,
  });
  return <News news={news} rows={view.rows} view={whales} now={now} amount={(x) => usdAmount(x)} onLook={onLook} />;
}

function Eye({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path d="M2.5 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="3" />{off ? <path d="M4 20L20 4" /> : null}
    </svg>
  );
}

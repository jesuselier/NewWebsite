"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type RefObject } from "react";
import { agoDays } from "@/lib/hub/codeFeed";
import { moveTone, signedPct } from "@/lib/hub/format";
import { FILTERS, FLAGS, inPart, rankIn, type FilterKey } from "@/lib/hub/glance";
import { SCORE_PARTS, VERDICTS } from "@/lib/hub/holdScore";
import { NOTES } from "@/lib/hub/labelNotes";
import { colsOf, glanceOf, inOrder, isTableSet, leaders, OPENS, SCORE_COLS, silent, sortsOf, startAt, VIEWS, type Col, type Net, type NetTableView, type TableSet, type ViewKey } from "@/lib/hub/netTable";
import { priceText } from "@/lib/hub/subnetView";
import { changeOf, netRow, noChange, type Back, type Live, type TermRow } from "@/lib/hub/terminal";
import { ageOf } from "@/lib/hub/trendPage";
import { useBack } from "../../_member/back";
import Title from "../../_member/Title";
import { useSwipe } from "../../_member/useSwipe";
import { useLiveChain, useStillNow } from "../../hub/_components/liveData";
import { useNarrow, usePhone } from "../../terminal/_components/store";
import { Change, NetStar, usePrices } from "../../whales/_components/bits";
import { useSubnets } from "../../whales/_components/follow";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import { warmNet, type NetView } from "../../whales/_components/SubnetCard";
import LinkIcons, { LinkSprite } from "./LinkIcons";
import Logo from "./Logo";
import { Ahead, Meter, ToneKey } from "./Mark";
import Named, { Under } from "./Named";
import Pick from "./Pick";
import { ScoreChip } from "./Score";
import Shape from "./Shape";
import Term from "./Term";
import { setUnit } from "./unit";
import { useRate, useSay } from "./say";

const ORDER = VIEWS.map((v) => v.key);
const START = { prices: startAt("prices"), score: startAt("score") } as const;
const NONE: readonly number[] = [];
const UNITS = [{ key: "usd", label: "USD" }, { key: "tao", label: "TAO" }] as const;
/** Rows drawn at first, and as many again whenever the last one comes near. */
const STEP = 40;
const CHANGES = new Set<string>(["h1", "d1", "d7", "d30"]);
/** The same candles for hours: a row whose price moved does not draw them again. */
const Week = memo(Shape);
const times = (x: number): string => `${x >= 10 ? Math.round(x) : x.toFixed(1)}x`;
const wallets = (n: number, did: string) => `${n} ${did}`;

type Say = ReturnType<typeof useSay>["say"];
type Shown = { live: Live; view: NetTableView; amount: (tao: number) => string; say: Say };

/** What a column says of a subnet. `top`: the words that lead it among the ones being compared. */
function Cell({ c, x: { r, m }, s, filter, top }: { c: Col; x: Net; s: Shown; filter: FilterKey; top: string | null }) {
  const { live, view, amount, say } = s;
  if (CHANGES.has(c.key)) {
    const ch = changeOf(r, c.key as Back, live, view);
    return ch === null ? <i className="gl-no">{noChange(r, c.key as Back)}</i> : <b className={moveTone(ch, 1)}>{signedPct(ch, 1)}</b>;
  }
  if (c.part !== undefined) {
    const cell = m?.cells?.[c.part];
    if (!cell) return null;
    const hot = silent(c.part, cell.tone);
    const words = say(cell.w);
    const won = !hot && top !== null && cell.x !== null && words === top;
    return <><b data-hot={hot || undefined} data-won={won || undefined}>{won ? <Ahead /> : null}{words.replace(/^under /, "<")}</b><Meter tone={cell.tone} level={cell.level} /></>;
  }
  switch (c.key) {
    case "px": return <b>{live.px === null ? "" : priceText(live.unit === "usd" ? live.px * live.usd! : live.px, live.unit, true)}</b>;
    case "vol": return r.vol === null ? null : <>{amount(r.vol)}</>;
    case "cap": return r.cap === null ? null : <>{amount(r.px && live.px !== null ? (r.cap * live.px) / r.px : r.cap)}</>;
    case "es": return m?.es == null ? null : <>{(m.es * 100).toFixed(m.es < 0.1 ? 2 : 1)}%</>;
    case "wk": return m ? <Week shape={m.wk[live.unit === "usd" ? 0 : 1]} label={`${r.name}, the past 7 days`} /> : null;
    case "score": return r.score === null || !r.verdict ? null : <><ScoreChip score={r.score} verdict={r.verdict} /><span className="nb-v">{VERDICTS[r.verdict]}</span></>;
    case "wh": return m?.wh ? (m.wh[1] + m.wh[2] ? <Change tao={m.wh[0]} amount={amount} none="0" /> : <i className="gl-no">0</i>) : null;
    case "who": return m?.wh ? <Sides a={m.wh[1]} b={m.wh[2]} left={wallets(m.wh[1], "bought")} right={wallets(m.wh[2], "sold")} none="No big moves" /> : null;
    case "in1": case "in7": return r[c.key] === null ? null : <Change tao={r[c.key]} amount={amount} none="0" />;
    case "side": return r.side ? <Sides a={r.side[0]} b={r.side[1]} left={amount(r.side[0])} right={amount(r.side[1])} none="No trades" /> : null;
    case "note": return <Note x={{ r, m }} filter={filter} s={s} />;
    default: return null;
  }
}

/** Two amounts on either side of one bar: what was bought in green, what was sold in red. */
function Sides({ a, b, left, right, none }: { a: number; b: number; left: string; right: string; none: string }) {
  if (!(a + b > 0)) return <i className="gl-no">{none}</i>;
  return (
    <span className="nb-two">
      <span className="dy-s" aria-hidden="true"><i style={{ width: `${((a / (a + b)) * 100).toFixed(1)}%` }} /></span>
      <i className="up">{left}</i><i className="dn">{right}</i>
    </span>
  );
}

/** Its warnings, the worst first; in a list that has a reason, why it is there. */
function Note({ x, filter, s }: { x: Net; filter: FilterKey; s: Shown }) {
  const { m } = x;
  const part = inPart(glanceOf(x));
  if ((filter === "flow" || filter === "quiet") && part !== null) return <><b className="up">{signedPct(part, 1)}</b><i>of its size came in</i></>;
  if (filter === "emit" && m?.em) return <><b className="up">{times(m.em)}</b><i>its size in emissions</i></>;
  if (filter === "code" && m?.code) return <><b>{m.code[1] >= 20 ? "20+" : m.code[1]} change{m.code[1] === 1 ? "" : "s"}</b><i>last {agoDays(m.code[0], s.view.at)}</i></>;
  if (!m?.fl.length) return <i className="gl-no">None</i>;
  return <><b className="dn">{FLAGS[m.fl[0]].label}</b>{m.fl.length > 1 ? <i>{`${m.fl.length - 1} more`}</i> : null}</>;
}

/** On a phone a row is its name and one number: what it stands by is that number, or the words under the name. */
function lineOf({ r, m }: Net, view: ViewKey, by: string, s: Shown): string {
  if (view === "score") return r.verdict ? (r.why ?? VERDICTS[r.verdict]) : "";
  if (view === "whales") return m?.wh ? (m.wh[1] + m.wh[2] ? `${wallets(m.wh[1], "bought")}, ${wallets(m.wh[2], "sold")}` : "No big moves") : "";
  if (by === "vol" && r.vol !== null) return `Volume ${s.amount(r.vol)}`;
  if (by === "es" && m?.es != null) return `${(m.es * 100).toFixed(1)}% of emissions`;
  if (by === "new" && m) return ageOf(m.since, s.view.at);
  return r.cap === null ? "" : s.amount(r.px && s.live.px !== null ? (r.cap * s.live.px) / r.px : r.cap);
}

type RowProps = { x: Net; cols: readonly Col[]; view: ViewKey; by: string; href: string; filter: FilterKey; tops: readonly (string | null)[] | null; on: boolean; picking: boolean; open: boolean; /** Which of its two shapes it can take here: what the other one would show is not drawn at all. */ phone: boolean; laptop: boolean; onOpen: (n: number) => void; onLook: (n: number) => void; onPick: (n: number) => void; data: NetTableView; px: number | null; usd: number | null; unit: "usd" | "tao"; at: number };
/** One subnet. Drawn again only when a number of its own moved. */
const Row = memo(function Row({ x, cols, view, by, href, filter, tops, on, picking, open, phone, laptop, onOpen, onLook, onPick, data, px, usd, unit, at }: RowProps) {
  const { r, m } = x;
  const { say, amount: some } = useSay(usd);
  const s: Shown = { live: { px, usd, unit, at }, view: data, amount: (tao) => some(Math.abs(tao)), say };
  const tap = (e: MouseEvent<HTMLElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (picking) return onPick(r.n);
    // on a phone a score opens in place, so two stand under each other
    if (view === "score" && e.currentTarget.closest(".nb")!.clientWidth < 680) onOpen(r.n);
    else onLook(r.n);
  };
  const cell = (key: string) => <Cell c={{ key, label: "", long: "", dir: null }} x={x} s={s} filter={filter} top={null} />;
  return (
    <li className="nb-r" data-on={on || undefined}>
      {phone ? null : <NetStar n={r.n} name={r.name} />}
      <a className="nb-go" href={href} aria-expanded={view === "score" ? open : undefined} onClick={tap} onPointerDown={() => warmNet(r.n)}>
        <Logo netuid={r.n} name={r.name} logo={r.logo} size={32} />
        <span className="nb-id"><Named name={r.name} /><Under tag={r.tag}>SN{r.n}</Under><i className="nb-line">{lineOf(x, view, by, s)}</i></span>
      </a>
      {cols.map((c) => <span key={c.key} className="nb-c" data-k={c.key}><Cell c={c} x={x} s={s} filter={filter} top={tops && c.part !== undefined ? tops[c.part] : null} /></span>)}
      {laptop ? null : <span className="nb-end">
        {view === "prices" ? <>{cell("px")}{cell(CHANGES.has(by) ? by : "d1")}</> : null}
        {view === "whales" ? <>{cell(by === "in1" || by === "in7" ? by : "wh")}{by === "in1" || by === "in7" ? null : cell("d1")}</> : null}
        {view === "score" && r.verdict && r.score !== null ? <>{m?.cells ? <span className="nb-bars" aria-hidden="true">{m.cells.map((k, i) => (k.level === null ? null : <i key={i} data-tone={k.tone} data-l={k.level} />))}</span> : null}<ScoreChip score={r.score} verdict={r.verdict} /></> : null}
      </span>}
      {phone && !picking ? null : (
        <button type="button" className="nb-p" aria-pressed={on} onClick={() => onPick(r.n)}>
          <span className="sr-only">{on ? `Take ${r.name} out` : `Compare ${r.name}`}</span>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d={on ? "M3.5 8.5 6.6 11.6 12.5 5" : "M8 3v10M3 8h10"} /></svg>
        </button>
      )}
      {open ? (
        <div className="nb-more">
          <Readings x={x} say={say} />
          <button type="button" className="btn-out" onClick={() => onLook(r.n)}>Chart and holders</button>
        </div>
      ) : null}
    </li>
  );
});

/** Every reading of its score, each with its bar. */
function Readings({ x: { m }, say, less }: { x: Net; say: Say; /** One that is said beside it already. */ less?: string }) {
  if (!m?.cells) return null;
  return (
    <dl className="nb-all">
      {SCORE_COLS.map((c) => {
        const cell = m.cells![c.part!];
        return c.key === less || (cell.x === null && SCORE_PARTS[c.part!].off !== undefined) ? null : (
          <div key={c.key}><dt><Term label={c.long}>{SCORE_PARTS[c.part!].rule}</Term></dt><dd><b data-hot={silent(c.part!, cell.tone) || undefined}>{say(cell.w)}</b><Meter tone={cell.tone} level={cell.level} /></dd></div>
        );
      })}
    </dl>
  );
}

/** The picked ones side by side where the table has no room for every reading: a reading a line, the best one marked. */
function Beside({ list, cols, tops, data, live, onLook }: { list: readonly Net[]; cols: readonly Col[]; tops: readonly (string | null)[]; data: NetTableView; live: (r: TermRow) => Live; onLook: (n: number) => void }) {
  const { say, amount } = useSay(useRate(data));
  return (
    <div className="nb-side">
      <table style={{ "--n": list.length } as CSSProperties}>
        <thead>
          <tr>
            {list.map(({ r }) => (
              <th key={r.n} scope="col">
                <button type="button" onPointerDown={() => warmNet(r.n)} onClick={() => onLook(r.n)}><Logo netuid={r.n} name={r.name} logo={r.logo} size={32} /><Named name={r.name} /></button>
                {r.score !== null && r.verdict ? <ScoreChip score={r.score} verdict={r.verdict} /> : null}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cols.filter((c) => c.part !== undefined).map((c) => (
            <tr key={c.key}>
              <th scope="row"><Term label={c.long}>{SCORE_PARTS[c.part!].rule}</Term></th>
              {list.map((x) => <td key={x.r.n} className="nb-c"><Cell c={c} x={x} s={{ live: live(x.r), view: data, amount, say }} filter="all" top={tops[c.part!]} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Every subnet in one table (netTable.ts): its prices, its whales or its score, one tight row each. The list, the order, the
 * stars and the picked ones stay as the view changes. A tap opens the subnet's window; two picked ones go to their
 * comparison, more stand under each other. On a phone a row has one number, and a score opens in place.
 */
export default function NetTable({ page, base, first }: { page: NetTableView; base: string; first: "prices" | "score" }) {
  const [{ view, filter, sort, picks }, put] = useBack<TableSet>(first === "score" ? "scores" : "subnets", START[first], isTableSet);
  const [look, setLook] = useState<Look | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [only, setOnly] = useState(false);
  const starred = useSubnets() ?? NONE;
  const { price, usd, unit } = usePrices(useMemo(() => ({ at: page.at, taoUsd: page.taoUsd, price: Object.fromEntries(page.rows.map((r) => [r.n, r.px ?? 0])) }), [page]));
  const { say } = useSay(usd);
  const chain = useLiveChain();
  // to the minute, so a row is not drawn again for it; while the chain stands still its last prices are the prices now (Still)
  const minute = Math.floor((chain?.t ?? 0) / 60_000) * 60_000;
  const at = useStillNow() ?? Math.max(page.at, minute);
  const cols = useMemo(() => colsOf(view, page.more), [view, page.more]);
  const phone = usePhone();
  // a phone's row has the week's candles beside its one number (nets.css), and none of the laptop's other columns
  const drawn = useMemo(() => (phone ? cols.filter((c) => view === "prices" && c.key === "wk") : cols), [phone, cols, view]);
  const nets = useMemo(() => { const by = new Map(page.more.map((m) => [m.n, m])); return page.rows.map((r): Net => ({ r, m: by.get(r.n) })); }, [page]);
  const lists = useMemo(() => {
    const by = new Map<FilterKey, Net[]>();
    for (const f of FILTERS) {
      const hits = nets.flatMap((x): [Net, number][] => { const k = rankIn(glanceOf(x), f.key, starred, page.at); return k === null ? [] : [[x, k]]; });
      if (f.key === "all" || hits.length) by.set(f.key, hits.sort((a, b) => b[1] - a[1]).map((h) => h[0]));
    }
    return by;
  }, [nets, starred, page.at]);
  const live = (r: TermRow): Live => ({ px: r.px === null ? null : price(r.n), usd, unit, at });
  const alone = only && picks.length > 1;
  const on = lists.has(filter) ? filter : "all";
  // a list opens in its own order, the strongest first
  const by = sort && (sort.key === "new" || cols.some((c) => c.key === sort.key && c.dir !== null)) ? sort : on === "all" || alone ? { key: OPENS[view], flip: false } : null;
  const some = alone ? nets.filter((x) => picks.includes(x.r.n)) : lists.get(on)!;
  const list = by ? inOrder(some, by, sortsOf(cols), live, page) : some;
  const tops = alone ? leaders(list, say) : null;
  const [rows, end] = useMoreRows(list.length);
  const show = (next: ViewKey) => put((was) => ({ ...was, view: next, sort: was.filter === "all" ? { key: OPENS[next], flip: false } : null }));
  const narrow = useNarrow();
  // on a phone the filters stay on the screen: another list starts at its top
  const toTop = () => { if (narrow) scrollTo({ top: 0, behavior: "instant" }); };
  const zone = useSwipe<HTMLUListElement>(ORDER, view, (next) => { show(next as ViewKey); toTop(); }, narrow && !picking && !alone);
  const day = nets.map((x) => changeOf(x.r, "d1", live(x.r), page));
  const [up, down] = [day.filter((d) => d !== null && d > 0).length, day.filter((d) => d !== null && d < 0).length];
  const spec = FILTERS.find((f) => f.key === on)!;
  const order = (key: string) => put((was) => ({ ...was, sort: { key, flip: by?.key === key ? !by.flip : false } }));
  const pick = useCallback((n: number) => put((was) => ({ ...was, picks: was.picks.includes(n) ? was.picks.filter((k) => k !== n) : [...was.picks, n] })), [put]);
  const toggle = useCallback((n: number) => setOpen((was) => (was === n ? null : n)), []);
  const onLook = useCallback((n: number) => setLook({ n }), []);
  const done = () => { put((was) => ({ ...was, picks: [] })); setOnly(false); setPicking(false); };
  const sheet = useMemo((): NetView => ({
    at: page.at,
    taoUsd: page.taoUsd,
    price: Object.fromEntries(page.rows.map((r) => [r.n, r.px ?? 0])),
    nets: Object.fromEntries(page.rows.map((r) => [r.n, { name: r.name, slug: r.slug, logo: r.logo, tag: r.tag }])),
    whales: [], movers: [], who: {},
  }), [page]);
  const small = useMemo(() => page.rows.map(netRow), [page]);
  const seen = look?.n === undefined ? undefined : nets.find((x) => x.r.n === look.n);
  const sorts = sortsOf(cols);
  return (
    <section className="nb" data-view={view} data-picking={picking || undefined} data-alone={tops ? "" : undefined} style={{ "--n": cols.length - 1 } as CSSProperties} aria-label="All subnets">
      <LinkSprite />
      <Title name="Subnets">
        <Pick wide label="What to show" value={view} options={VIEWS} onPick={show} />
        <span className="nb-ud" title="Past day"><b className="up">{up} up</b><span className="dy-s" aria-hidden="true"><i style={{ width: `${((up / Math.max(1, up + down)) * 100).toFixed(1)}%` }} /></span><b className="dn">{down} down</b></span>
        {page.taoUsd !== null ? <Pick label="Currency" value={unit} options={UNITS} onPick={setUnit} /> : null}
      </Title>
      <div className="nb-tools">
        <div className="gl-chips" role="group" aria-label="Show">
          {FILTERS.filter((f) => lists.has(f.key)).map((f) => (
            <button key={f.key} type="button" aria-pressed={f.key === on} onClick={() => { setOnly(false); put((was) => ({ ...was, filter: f.key, sort: f.key === "all" ? { key: OPENS[was.view], flip: false } : null })); toTop(); }}>{f.label} <i>{lists.get(f.key)!.length}</i></button>
          ))}
        </div>
        <div className="nb-sort">
          <label><span className="sr-only">Sort by</span><select value={by?.key ?? ""} onChange={(e) => put((was) => ({ ...was, sort: { key: e.target.value, flip: false } }))}>{by ? null : <option value="">Strongest first</option>}{sorts.map((c) => <option key={c.key} value={c.key}>{c.long}</option>)}</select></label>
          <button type="button" className="nb-flip" data-flip={by?.flip || undefined} disabled={!by} onClick={() => by && order(by.key)}><span className="sr-only">Turn the order round</span></button>
          <button type="button" className="nb-cmp" aria-pressed={picking} onClick={() => (picking ? done() : setPicking(true))}>Compare</button>
        </div>
      </div>
      {spec.say ? <p className="gl-say">{spec.say}</p> : null}
      <div className="nb-top">
        <span />
        <span>Subnet</span>
        {cols.map((c) => {
          const mine = by?.key === c.key;
          const words = c.part === undefined ? c.label : <><span title={SCORE_PARTS[c.part].rule}>{c.label}</span></>;
          return c.dir === null ? <span key={c.key} data-k={c.key}>{c.key === "note" && on !== "all" && on !== "star" && on !== "watch" && on !== "whales" ? "Why" : c.label}</span> : (
            <button key={c.key} type="button" data-k={c.key} aria-pressed={mine} data-up={mine && (c.dir === 1) !== !!by?.flip ? "" : undefined} onClick={() => order(c.key)}>{words}</button>
          );
        })}
        <span className="sr-only">Compare</span>
      </div>
      <ul ref={zone} className="nb-list">
        {list.slice(0, rows).map((x) => (
          <Row key={x.r.n} x={x} cols={drawn} phone={phone} laptop={!narrow} view={view} by={by?.key ?? ""} href={`${base}/${x.r.slug}`} filter={on} tops={tops} on={picks.includes(x.r.n)} picking={picking} open={view === "score" && open === x.r.n} onOpen={toggle} onLook={onLook} onPick={pick} data={page} px={x.r.px === null ? null : price(x.r.n)} usd={usd} unit={unit} at={at} />
        ))}
      </ul>
      {tops ? <Beside list={list} cols={cols} tops={tops} data={page} live={live} onLook={onLook} /> : null}
      <div ref={end} className="nb-last" aria-hidden="true" />
      {picks.length || picking ? (
        <div className="sb-bar" role="status">
          <b>{picks.length === 0 ? "Pick two or more" : picks.length === 1 ? "1 picked, add another" : `${picks.length} picked`}</b>
          {picks.length === 2 && !alone ? <a className="nb-vs" href={`${base}/${picks[0]}-vs-${picks[1]}`}>Compare</a> : null}
          {picks.length > 2 || alone ? <button type="button" onClick={() => { setOnly(!alone); setPicking(false); put((was) => ({ ...was, view: "score", sort: { key: "score", flip: false } })); }}>{alone ? "Back" : "Compare"}</button> : null}
          <button type="button" className="sb-x" onClick={done}>Clear</button>
        </div>
      ) : null}
      {view === "score" ? <ToneKey /> : null}
      <div className="wh"><Sheet
        view={sheet}
        rows={small}
        look={look}
        base={base}
        onLook={setLook}
        extra={seen ? {
          links: <LinkIcons links={seen.r.links} name={seen.r.name} />,
          cells: <Cells x={seen} at={page.at} />,
          under: <>{seen.m?.fl.length ? <ul className="gl-fl" aria-label="Warnings">{seen.m.fl.map((i) => <li key={i}>{FLAGS[i].label}</li>)}</ul> : null}<Readings x={seen} say={say} less="posts" /></>,
        } : undefined}
      /></div>
    </section>
  );
}

/** How many rows are drawn: more of them whenever the end of the list comes near the screen. */
function useMoreRows(all: number): [number, RefObject<HTMLDivElement | null>] {
  const [n, setN] = useState(STEP);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (n >= all || !end.current) return;
    const eye = new IntersectionObserver((hits) => { if (hits.some((h) => h.isIntersecting)) setN((was) => was + STEP); }, { rootMargin: "900px 0px" });
    eye.observe(end.current);
    return () => eye.disconnect();
  }, [n, all]);
  return [n, end];
}

/** What the window has here besides: a week of whales, emissions next to its size, the last code, and its social score. */
function Cells({ x: { r, m }, at }: { x: Net; at: number }) {
  const none = <i className="wh-flat">Not known</i>;
  const social = m?.cells?.[SCORE_PARTS.findIndex((p) => p.key === "posts")];
  return (
    <>
      <div><dt><Term label="Emissions">{NOTES.emissions}</Term></dt><dd>{m?.em == null ? none : <>{times(m.em)} <small>its size</small></>}</dd></div>
      <div><dt><Term label="Last code">{NOTES.code}</Term></dt><dd>{m?.code ? agoDays(m.code[0], at) : none}</dd></div>
      {r.own ? <div><dt>Top 10 hold</dt><dd>{Math.round(r.own[1] * 100)}%</dd></div> : null}
      {social && m?.post ? <div><dt><Term label="Social score">{NOTES.posts}</Term></dt><dd><b data-tone={social.tone}>{String(social.w[0])}</b> <small>{m.post}</small></dd></div> : null}
    </>
  );
}

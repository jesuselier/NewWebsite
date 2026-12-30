"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { agoDays } from "@/lib/hub/codeFeed";
import { signedPct } from "@/lib/hub/format";
import { FILTERS, FLAGS, inPart, rankIn, type FilterKey } from "@/lib/hub/glance";
import { NOTES } from "@/lib/hub/labelNotes";
import { amountText, changeNow, priceText, upDown, type OverviewItem, type Unit } from "@/lib/hub/subnetView";
import type { NetRow } from "@/lib/hub/terminal";
import { money } from "@/lib/hub/whales";
import { pointWords, postTone, postWords } from "@/lib/hub/xPosts";
import { useLiveChain } from "../../hub/_components/liveData";
import { useBack } from "../../_member/back";
import Sheet, { type Look } from "../../whales/_components/Sheet";
import { warmNet, type NetView } from "../../whales/_components/SubnetCard";
import { useSubnets } from "../../whales/_components/follow";
import LinkIcons, { LinkSprite } from "./LinkIcons";
import Logo from "./Logo";
import Named, { Under } from "./Named";
import Pick from "./Pick";
import { ScoreChip } from "./Score";
import Shape from "./Shape";
import Term from "./Term";
import { setUnit, useUnit } from "./unit";
import { useNow } from "./useNow";

const [D1, D7, D30] = [0, 1, 2];
const FIRST = 24;
const NONE: readonly number[] = [];

type Sort = "cap" | "d1" | "d7" | "d30" | "new" | "score" | "wh" | "in7" | "code";
const ORDERS = [
  { key: "cap", label: "Biggest", short: "Big" },
  { key: "d1", label: "Up most", short: "Up" },
  { key: "-d1", label: "Down most", short: "Down" },
  { key: "new", label: "Newest", short: "New" },
] as const;
const BY_SCORE = { key: "score", label: "Top score", short: "Score" } as const;

/** `px`: its price in TAO now. A change is the one its row shows; TAO's own way is the same for every row and changes no order. */
function valueOf(x: OverviewItem, key: Sort, unit: Unit, px: number | null): number | null {
  switch (key) {
    case "cap": return x.cap;
    case "d1": return changeNow(x[unit].sp[D1]?.[2], x.px, px);
    case "d7": return changeNow(x[unit].sp[D7]?.[2], x.px, px);
    case "d30": return changeNow(x[unit].sp[D30]?.[2], x.px, px);
    case "new": return x.since;
    case "score": return x.score?.[0] ?? null;
    case "wh": return x.sig?.wh && x.sig.wh[1] + x.sig.wh[2] > 0 ? x.sig.wh[0] : null;
    case "in7": return x.sig?.in7 ?? null;
    case "code": return x.code?.[0] ?? null;
  }
}

/** How the list is set; `sort` null: in the chosen list's own order. */
type ListSet = { filter: FilterKey; sort: { key: Sort; up: boolean } | null; all: boolean };
const START: ListSet = { filter: "all", sort: { key: "cap", up: false }, all: false };
const SORT_KEYS: readonly unknown[] = ["cap", "d1", "d7", "d30", "new", "score", "wh", "in7", "code"] satisfies Sort[];
const isSet = (x: unknown): x is ListSet => {
  const s = x as ListSet | null;
  return typeof s?.all === "boolean" && FILTERS.some((f) => f.key === s.filter) && (s.sort === null || (SORT_KEYS.includes(s.sort?.key) && typeof s.sort.up === "boolean"));
};

/** The columns of a wide screen, in the order they stand; `sort`: its head is a button. */
type Head = { key: Sort | "px" | "sh" | "note" | "ln"; label: string };
const FREE: readonly Head[] = [{ key: "px", label: "Price" }, { key: "sh", label: "Past 30 days" }, { key: "d7", label: "7 days" }, { key: "d30", label: "30 days" }, { key: "cap", label: "Market cap" }, { key: "code", label: "Last code" }, { key: "ln", label: "Links" }];
const FULL: readonly Head[] = [{ key: "px", label: "Price" }, { key: "sh", label: "Past 30 days" }, { key: "d30", label: "30 days" }, { key: "cap", label: "Market cap" }, { key: "score", label: "Score" }, { key: "wh", label: "Whales, 7D" }, { key: "in7", label: "Inflows, 7D" }, { key: "code", label: "Last code" }, { key: "note", label: "Warnings" }, { key: "ln", label: "Links" }];
const SORTS = new Set<string>(["cap", "d7", "d30", "score", "wh", "in7", "code"]);

function Pct({ x, d = 1 }: { x: number | null; d?: number }) {
  return x === null ? <i className="gl-no">New</i> : <b className={x >= 0 ? "up" : "dn"}>{signedPct(x, d)}</b>;
}
/** An amount of TAO in the chosen unit, with its sign and colour. */
function Net({ tao, unit, usd }: { tao: number | null; unit: Unit; usd: number | null }) {
  if (tao === null) return null;
  const v = Math.abs(tao);
  if (v < 1) return <i className="gl-no">0</i>;
  return <b className={tao > 0 ? "up" : "dn"}>{tao > 0 ? "+" : "-"}{unit === "usd" && usd !== null ? money(v * usd) : amountText(v, "tao")}</b>;
}
const wallets = (n: number, did: string) => `${n} wallet${n === 1 ? "" : "s"} ${did}`;
const whaleWords = ([, b, s]: [number, number, number]): string => (b && s ? `${b} bought, ${s} sold` : b ? wallets(b, "bought") : s ? wallets(s, "sold") : "No big moves");

/** Its warnings, the worst first: two of them, and how many more. */
function Flags({ fl }: { fl: readonly number[] }) {
  if (!fl.length) return <i className="gl-no">No warnings</i>;
  return <><b className="dn">{FLAGS[fl[0]].label}</b>{fl.length > 1 ? <i>{`${fl.length - 1} more`}</i> : null}</>;
}

/** Why it is in the chosen list. */
function Reason({ x, filter, unit, usd }: { x: OverviewItem; filter: FilterKey; unit: Unit; usd: number | null }) {
  const s = x.sig;
  const part = inPart({ n: x.n, cap: x.cap, d7: null, sig: s });
  if (filter === "whales" && s?.wh) return <><Net tao={s.wh[0]} unit={unit} usd={usd} /><i>{whaleWords(s.wh)}</i></>;
  if ((filter === "flow" || filter === "quiet") && s && part !== null) return <><b className="up">{signedPct(part, 1)}</b><i>of its size came in</i></>;
  if (filter === "emit" && s?.em) return <><b className="up">{times(s.em)}</b><i>its size in emissions</i></>;
  if (filter === "code" && x.code) return <><b>{x.code[1] >= 20 ? "20+" : x.code[1]} change{x.code[1] === 1 ? "" : "s"}</b><i>in 7 days</i></>;
  return s ? <Flags fl={s.fl} /> : null;
}
const times = (x: number): string => `${x >= 10 ? Math.round(x) : x.toFixed(1)}x`;

type RowProps = { x: OverviewItem; href: string; unit: Unit; taoUsd: number | null; at: number; filter: FilterKey; member: boolean; onLook: (n: number) => void };
/** One subnet: its price and changes move with the live feed, and so does the order they stand in. */
function Row({ x, href, unit, taoUsd, at, filter, member, onLook }: RowProps) {
  const now = useNow(x.n, { tao: x.px, taoUsd, at });
  const px = unit === "usd" ? now.usd : now.tao;
  const then = x.px === null ? null : unit === "tao" ? x.px : taoUsd === null ? null : x.px * taoUsd;
  const ch = (i: number) => changeNow(x[unit].sp[i]?.[2], then, px);
  const [d, w, m] = [ch(D1), ch(D7), ch(D30)];
  const cap = x.cap === null ? null : unit === "usd" ? (taoUsd === null ? null : amountText(x.cap * taoUsd, "usd")) : amountText(x.cap, "tao");
  const s = x.sig;
  const open = (e: MouseEvent) => {
    if (!member || !x.open || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onLook(x.n);
  };
  return (
    <li className="gl-r">
      <a className="gl-go" href={href} onClick={open} onPointerDown={member && x.open ? () => warmNet(x.n) : undefined}>
        <Logo netuid={x.n} name={x.name} logo={x.logo} size={40} />
        <span className="gl-id"><Named name={x.name} tag={x.tag} /><i>SN{x.n}{cap ? <em> {cap}</em> : null}</i><Under tag={x.tag}>SN{x.n}</Under></span>
      </a>
      <span className="gl-px"><b>{px === null ? "" : priceText(px, unit, true)}</b>{!x.open ? <i>Not trading yet</i> : d === null ? <i>New</i> : <i className={d >= 0 ? "up" : "dn"}>{signedPct(d, 1)}</i>}</span>
      <span className="gl-sh"><Shape shape={x[unit].shape} label={`${x.name}, 30 days`} /></span>
      <span className="gl-mid">
        {member ? null : <span className="gl-m7"><small>7 days</small>{x.open ? <Pct x={w} /> : null}</span>}
        <span className="gl-m30"><small>30 days</small>{x.open ? <Pct x={m} /> : null}</span>
        <span className="gl-cap">{cap}</span>
        {member ? (
          <>
            <span className="gl-sc">{x.score ? <ScoreChip score={x.score[0]} verdict={x.score[1]} /> : null}</span>
            <span className="gl-w">{s?.wh ? (s.wh[1] + s.wh[2] ? <Net tao={s.wh[0]} unit={unit} usd={taoUsd} /> : <i className="gl-no">0</i>) : null}</span>
            <span className="gl-w"><Net tao={s?.in7 ?? null} unit={unit} usd={taoUsd} /></span>
            <span className="gl-code">{x.code ? agoDays(x.code[0], at) : ""}</span>
            <span className="gl-note"><Reason x={x} filter={filter} unit={unit} usd={taoUsd} /></span>
          </>
        ) : <span className="gl-code">{x.code ? agoDays(x.code[0], at) : ""}</span>}
      </span>
      <LinkIcons links={x.links} name={x.name} />
    </li>
  );
}

/**
 * Every subnet at a glance (Dec 28, 2026): one tight row each, with where to go for more: its site, code, X and Discord.
 * Members (`member`) see what stands out too, pick a list by it, and a tap opens the subnet in one window.
 */
export default function Glance({ items, base, hasUsd, taoUsd, at, member = false }: { items: OverviewItem[]; base: string; hasUsd: boolean; taoUsd: number | null; at: number; member?: boolean }) {
  const unit = useUnit(hasUsd);
  const [{ filter, sort, all }, put] = useBack("subnets", START, isSet);
  const setSort = (next: ListSet["sort"]) => put((was) => ({ ...was, sort: next }));
  const [look, setLook] = useState<Look | null>(null);
  const starred = useSubnets() ?? NONE;
  const lists = useMemo(() => {
    if (!member) return null;
    const by = new Map<FilterKey, [OverviewItem, number][]>();
    for (const f of FILTERS) {
      const rows = items.flatMap((x): [OverviewItem, number][] => {
        const r = rankIn({ ...x, d7: x.tao.sp[D7]?.[2] ?? null }, f.key, starred, at);
        return r === null ? [] : [[x, r]];
      });
      if (f.key === "all" || rows.length) by.set(f.key, rows.sort((a, b) => b[1] - a[1]));
    }
    return by;
  }, [items, member, starred, at]);
  const on = lists?.has(filter) ? filter : "all";
  const chain = useLiveChain();
  const prices = chain && chain.t > at ? chain.prices : null;
  const list = useMemo(() => {
    const rows = lists?.get(on)?.map((r) => r[0]) ?? items;
    // a list opens in its own order, the strongest first; the whole one by size, as it comes
    if (!sort || (sort.key === "cap" && !sort.up && on === "all")) return rows;
    return rows
      .map((x) => [x, valueOf(x, sort.key, unit, prices?.get(x.n) ?? x.px)] as const)
      .sort((a, b) => (a[1] === null ? (b[1] === null ? 0 : 1) : b[1] === null ? -1 : sort.up ? a[1] - b[1] : b[1] - a[1]))
      .map(([x]) => x);
  }, [items, lists, on, sort, unit, prices]);
  const shown = all || on !== "all" ? list : list.slice(0, FIRST);
  const heads = member ? FULL : FREE;
  const orders = member ? [...ORDERS.slice(0, 1), BY_SCORE, ...ORDERS.slice(1)] : ORDERS;
  const order = orders.find((o) => sort && o.key === `${sort.up ? "-" : ""}${sort.key}`)?.key;
  const spec = FILTERS.find((f) => f.key === on)!;
  const view = useMemo((): NetView => ({
    at,
    taoUsd,
    price: Object.fromEntries(items.map((x) => [x.n, x.px ?? 0])),
    nets: Object.fromEntries(items.map((x) => [x.n, { name: x.name, slug: x.slug, logo: x.logo, tag: x.tag }])),
    whales: [],
    movers: [],
    who: {},
  }), [items, taoUsd, at]);
  const rows = useMemo(() => (member ? rowsOf(items, taoUsd) : []), [items, taoUsd, member]);
  const seen = look?.n === undefined ? undefined : items.find((x) => x.n === look.n);
  return (
    <section className="gl" aria-labelledby="gl-h" data-member={member ? "" : undefined}>
      <LinkSprite />
      <div className="sg-head">
        <h2 id="gl-h">All subnets</h2>
        <Pick label="Order" value={order ?? ("" as "cap")} options={orders} onPick={(k) => setSort(k === "-d1" ? { key: "d1", up: true } : { key: k, up: false })} wide />
        {member && hasUsd ? <div className="gl-unit"><Pick label="Currency" value={unit} options={[{ key: "usd", label: "USD" }, { key: "tao", label: "TAO" }]} onPick={setUnit} /></div> : null}
      </div>
      {member ? <UpDown items={items} unit={unit} /> : null}
      {lists ? (
        <div className="gl-chips" role="group" aria-label="Show">
          {FILTERS.filter((f) => lists.has(f.key)).map((f) => (
            <button key={f.key} type="button" aria-pressed={f.key === on} onClick={() => put((was) => ({ ...was, filter: f.key, sort: f.key === "all" ? START.sort : null }))}>
              {f.label} <i>{lists.get(f.key)!.length}</i>
            </button>
          ))}
        </div>
      ) : null}
      {spec.say ? <p className="gl-say">{spec.say}</p> : null}
      <div className="gl-top">
        <span>Subnet</span>
        {heads.map((h) => {
          const mine = sort?.key === h.key;
          return SORTS.has(h.key) ? (
            <button key={h.key} type="button" data-k={h.key} aria-pressed={mine} data-up={mine && sort.up ? "" : undefined} onClick={() => setSort({ key: h.key as Sort, up: mine && !sort.up })}>{h.label}</button>
          ) : <span key={h.key} data-k={h.key}>{h.key === "note" && on !== "all" && on !== "star" && on !== "watch" ? "Why" : h.label}</span>;
        })}
      </div>
      <ul className="gl-list">
        {shown.map((x) => <Row key={x.n} x={x} href={`${base}/${x.slug}`} unit={unit} taoUsd={taoUsd} at={at} filter={on} member={member} onLook={(n) => setLook({ n })} />)}
      </ul>
      {shown.length < list.length ? <button type="button" className="btn-out sg-all" onClick={() => put((was) => ({ ...was, all: true }))}>Show all {list.length}</button> : null}
      {member ? (
        <div className="wh"><Sheet
          view={view}
          rows={rows}
          look={look}
          base={base}
          onLook={setLook}
          extra={seen ? {
            links: <LinkIcons links={seen.links} name={seen.name} />,
            cells: <Cells x={seen} unit={unit} usd={taoUsd} at={at} />,
            under: seen.sig?.fl.length ? <ul className="gl-fl" aria-label="Warnings">{seen.sig.fl.map((i) => <li key={i}>{FLAGS[i].label}</li>)}</ul> : null,
          } : undefined}
        /></div>
      ) : null}
    </section>
  );
}

/** The day in one line: how many are up, how many are down. A visitor has the same count over the picture of every candle. */
function UpDown({ items, unit }: { items: readonly OverviewItem[]; unit: Unit }) {
  const { up, down } = upDown(items, unit);
  if (!up && !down) return null;
  return (
    <p className="gl-ud">
      <span>Past day</span><b className="up">{up} up</b>
      <span className="dy-s" aria-hidden="true"><i style={{ width: `${((up / (up + down)) * 100).toFixed(1)}%` }} /></span>
      <b className="dn">{down} down</b>
    </p>
  );
}

/** The window's numbers, from the list's own. */
function rowsOf(items: readonly OverviewItem[], taoUsd: number | null): NetRow[] {
  const was = (px: number | null, change: number | undefined) => [px === null || change === undefined ? null : px / (1 + change)];
  return items.map((x) => ({
    n: x.n, px: x.px, cap: x.cap, vol: x.sig?.vol ?? null, busy: x.sig?.busy ?? null, side: x.sig?.side ?? null, in1: x.sig?.in1 ?? null, score: x.score?.[0] ?? null, verdict: x.score?.[1] ?? null,
    // its score is red: the first of its warnings is why
    ...(x.score?.[1] === "high" && x.sig?.fl.length ? { why: FLAGS[x.sig.fl[0]].label } : {}),
    was: { tao: was(x.px, x.tao.sp[D1]?.[2]), usd: was(x.px === null || taoUsd === null ? null : x.px * taoUsd, x.usd.sp[D1]?.[2]) },
  }));
}

/** What the window has here besides: a week of whales and inflows, emissions next to its size, the last code and X post. */
function Cells({ x, unit, usd, at }: { x: OverviewItem; unit: Unit; usd: number | null; at: number }) {
  const s = x.sig;
  const none = <i className="wh-flat">Not known</i>;
  return (
    <>
      <div><dt><Term label="Whales, 7 days">{NOTES.whales}</Term></dt><dd>{!s?.wh ? none : s.wh[1] + s.wh[2] ? <Net tao={s.wh[0]} unit={unit} usd={usd} /> : <i className="wh-flat">No big moves</i>}</dd></div>
      <div><dt><Term label="Inflows, 7 days">{NOTES.in7}</Term></dt><dd>{s?.in7 == null ? none : <Net tao={s.in7} unit={unit} usd={usd} />}</dd></div>
      <div><dt><Term label="Emissions">{NOTES.emissions}</Term></dt><dd>{s?.em == null ? none : <>{times(s.em)} <small>its size</small></>}</dd></div>
      <div><dt><Term label="Last code">{NOTES.code}</Term></dt><dd>{x.code ? agoDays(x.code[0], at) : none}</dd></div>
      {s?.post == null ? null : <div><dt><Term label="Social score">{NOTES.posts}</Term></dt><dd><b data-tone={postTone(s.post)}>{pointWords(s.post)}</b> <small>{postWords(s.post)}</small></dd></div>}
    </>
  );
}

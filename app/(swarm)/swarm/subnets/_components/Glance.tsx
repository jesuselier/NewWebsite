"use client";

import { useMemo } from "react";
import { agoDays } from "@/lib/hub/codeFeed";
import { signedPct } from "@/lib/hub/format";
import { amountText, changeNow, priceText, type OverviewItem, type Unit } from "@/lib/hub/subnetView";
import { useLiveChain } from "../../hub/_components/liveData";
import { useBack } from "../../_member/back";
import LinkIcons, { LinkSprite } from "./LinkIcons";
import Logo from "./Logo";
import Named, { Under } from "./Named";
import Pick from "./Pick";
import Shape from "./Shape";
import { useUnit } from "./unit";
import { useNow } from "./useNow";

const [D1, D7, D30] = [0, 1, 2];
const FIRST = 24;

type Sort = "cap" | "d1" | "d7" | "d30" | "new" | "code";
const ORDERS = [
  { key: "cap", label: "Biggest", short: "Big" },
  { key: "d1", label: "Up most", short: "Up" },
  { key: "-d1", label: "Down most", short: "Down" },
  { key: "new", label: "Newest", short: "New" },
] as const;

/** `px`: its price in TAO now. A change is the one its row shows; TAO's own way is the same for every row and changes no order. */
function valueOf(x: OverviewItem, key: Sort, unit: Unit, px: number | null): number | null {
  switch (key) {
    case "cap": return x.cap;
    case "d1": return changeNow(x[unit].sp[D1]?.[2], x.px, px);
    case "d7": return changeNow(x[unit].sp[D7]?.[2], x.px, px);
    case "d30": return changeNow(x[unit].sp[D30]?.[2], x.px, px);
    case "new": return x.since;
    case "code": return x.code?.[0] ?? null;
  }
}

/** How the list is set. */
type ListSet = { sort: { key: Sort; up: boolean }; all: boolean };
const START: ListSet = { sort: { key: "cap", up: false }, all: false };
const SORT_KEYS: readonly unknown[] = ["cap", "d1", "d7", "d30", "new", "code"] satisfies Sort[];
const isSet = (x: unknown): x is ListSet => {
  const s = x as ListSet | null;
  return typeof s?.all === "boolean" && SORT_KEYS.includes(s.sort?.key) && typeof s.sort.up === "boolean";
};

/** The columns of a wide screen, in the order they stand; `sort`: its head is a button. */
type Head = { key: Sort | "px" | "sh" | "ln"; label: string };
const HEADS: readonly Head[] = [{ key: "px", label: "Price" }, { key: "sh", label: "Past 30 days" }, { key: "d7", label: "7 days" }, { key: "d30", label: "30 days" }, { key: "cap", label: "Market cap" }, { key: "code", label: "Last code" }, { key: "ln", label: "Links" }];
const SORTS = new Set<string>(["cap", "d7", "d30", "code"]);

function Pct({ x, d = 1 }: { x: number | null; d?: number }) {
  return x === null ? <i className="gl-no">New</i> : <b className={x >= 0 ? "up" : "dn"}>{signedPct(x, d)}</b>;
}
type RowProps = { x: OverviewItem; href: string; unit: Unit; taoUsd: number | null; at: number };
/** One subnet: its price and changes move with the live feed, and so does the order they stand in. */
function Row({ x, href, unit, taoUsd, at }: RowProps) {
  const now = useNow(x.n, { tao: x.px, taoUsd, at });
  const px = unit === "usd" ? now.usd : now.tao;
  const then = x.px === null ? null : unit === "tao" ? x.px : taoUsd === null ? null : x.px * taoUsd;
  const ch = (i: number) => changeNow(x[unit].sp[i]?.[2], then, px);
  const [d, w, m] = [ch(D1), ch(D7), ch(D30)];
  const cap = x.cap === null ? null : unit === "usd" ? (taoUsd === null ? null : amountText(x.cap * taoUsd, "usd")) : amountText(x.cap, "tao");
  return (
    <li className="gl-r">
      <a className="gl-go" href={href}>
        <Logo netuid={x.n} name={x.name} logo={x.logo} size={40} />
        <span className="gl-id"><Named name={x.name} tag={x.tag} /><i>SN{x.n}{cap ? <em> {cap}</em> : null}</i><Under tag={x.tag}>SN{x.n}</Under></span>
      </a>
      <span className="gl-px"><b>{px === null ? "" : priceText(px, unit, true)}</b>{!x.open ? <i>Not trading yet</i> : d === null ? <i>New</i> : <i className={d >= 0 ? "up" : "dn"}>{signedPct(d, 1)}</i>}</span>
      <span className="gl-sh"><Shape shape={x[unit].shape} label={`${x.name}, 30 days`} /></span>
      <span className="gl-mid">
        <span className="gl-m7"><small>7 days</small>{x.open ? <Pct x={w} /> : null}</span>
        <span className="gl-m30"><small>30 days</small>{x.open ? <Pct x={m} /> : null}</span>
        <span className="gl-cap">{cap}</span>
        <span className="gl-code">{x.code ? agoDays(x.code[0], at) : ""}</span>
      </span>
      <LinkIcons links={x.links} name={x.name} />
    </li>
  );
}

/**
 * Every subnet at a glance (Dec 28, 2026): one tight row each, with where to go for more: its site, code, X and Discord.
 * For anyone; members have a table of their own (NetTable.tsx).
 */
export default function Glance({ items, base, hasUsd, taoUsd, at }: { items: OverviewItem[]; base: string; hasUsd: boolean; taoUsd: number | null; at: number }) {
  const unit = useUnit(hasUsd);
  const [{ sort, all }, put] = useBack("subnets-free", START, isSet);
  const setSort = (next: ListSet["sort"]) => put((was) => ({ ...was, sort: next }));
  const chain = useLiveChain();
  const prices = chain && chain.t > at ? chain.prices : null;
  const list = useMemo(() => {
    // by size, as it comes
    if (sort.key === "cap" && !sort.up) return items;
    return items
      .map((x) => [x, valueOf(x, sort.key, unit, prices?.get(x.n) ?? x.px)] as const)
      .sort((a, b) => (a[1] === null ? (b[1] === null ? 0 : 1) : b[1] === null ? -1 : sort.up ? a[1] - b[1] : b[1] - a[1]))
      .map(([x]) => x);
  }, [items, sort, unit, prices]);
  const shown = all ? list : list.slice(0, FIRST);
  const order = ORDERS.find((o) => o.key === `${sort.up ? "-" : ""}${sort.key}`)?.key;
  return (
    <section className="gl" aria-labelledby="gl-h">
      <LinkSprite />
      <div className="sg-head">
        <h2 id="gl-h">All subnets</h2>
        <Pick label="Order" value={order ?? ("" as "cap")} options={ORDERS} onPick={(k) => setSort(k === "-d1" ? { key: "d1", up: true } : { key: k, up: false })} wide />
      </div>
      <div className="gl-top">
        <span>Subnet</span>
        {HEADS.map((h) => {
          const mine = sort.key === h.key;
          return SORTS.has(h.key) ? (
            <button key={h.key} type="button" data-k={h.key} aria-pressed={mine} data-up={mine && sort.up ? "" : undefined} onClick={() => setSort({ key: h.key as Sort, up: mine && !sort.up })}>{h.label}</button>
          ) : <span key={h.key} data-k={h.key}>{h.label}</span>;
        })}
      </div>
      <ul className="gl-list">
        {shown.map((x) => <Row key={x.n} x={x} href={`${base}/${x.slug}`} unit={unit} taoUsd={taoUsd} at={at} />)}
      </ul>
      {shown.length < list.length ? <button type="button" className="btn-out sg-all" onClick={() => put((was) => ({ ...was, all: true }))}>Show all {list.length}</button> : null}
    </section>
  );
}

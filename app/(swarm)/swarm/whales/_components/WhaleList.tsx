"use client";

import { memo, useState, type ReactNode } from "react";
import { bytesOf } from "@/lib/hub/myWallet";
import { isWallet } from "@/lib/hub/walletLook";
import { KIND_TAG, SPANS, calledAs, flowOf, totalOf, type SpanKey, type Whale, type WhaleView } from "@/lib/hub/whales";
import { isYesNo, useBack } from "../../_member/back";
import { useLabels } from "../../_member/labels";
import Logo from "../../subnets/_components/Logo";
import Pick from "../../subnets/_components/Pick";
import { Change, Owner, Star, usePrices } from "./bits";
import { useStarred } from "./starred";
import { useNames } from "./useLook";

const SORTS = [
  { key: "worth", label: "Biggest" },
  { key: "added", label: "Adding" },
  { key: "sold", label: "Selling" },
  { key: "mine", label: "Starred" },
] as const;
type Sort = (typeof SORTS)[number]["key"];

type ListProps = { view: WhaleView; span: SpanKey; rows?: number; /** Whale watch: it has the order and the search over the list. */ by?: Exclude<Sort, "mine">; find?: string; /** The wallet shown beside the list. */ on?: string | null; onWhale: (w: string) => void };
/** The wallets with the most in subnet tokens: how much, what they did lately, and the three subnets that are the most of it. */
function WhaleList({ view, span, rows = 20, by, find = "", on, onWhale }: ListProps) {
  const { price, amount } = usePrices(view);
  const [mine, setSort] = useState<Sort>("worth");
  const [open, setOpen] = useBack(by ? "whales-all" : "whales-tile-all", false, isYesNo);
  const labels = useLabels();
  const sort = by ?? mine;
  /** Among the biggest: what a search for one says. Else its place in the order that was chosen. */
  const place = new Map(view.whales.map((x, i) => [x.w, i + 1]));
  const q = find.trim().toLowerCase();
  const worth = (x: Whale) => totalOf(x, price);
  const flow = (x: Whale) => flowOf(x, span, price);
  const list = view.whales
    .filter((x) => (q ? `${x.w} ${labels[x.w] ?? ""} ${view.who[x.w]?.name ?? ""} ${KIND_TAG[view.who[x.w]?.kind ?? "whale"]}`.toLowerCase().includes(q) : true))
    .map((x) => ({ x, tao: worth(x), by: flow(x) }))
    .filter((r) => (q ? true : sort === "added" ? (r.by ?? 0) > 1 : sort === "sold" ? (r.by ?? 0) < -1 : true))
    .sort((a, b) => (sort === "added" ? b.by! - a.by! : sort === "sold" ? a.by! - b.by! : b.tao - a.tao));
  const shown = open || q ? list : list.slice(0, rows);
  // an address that is not among them can be opened and starred all the same
  const other = !list.length && isWallet(find) && bytesOf(find.trim()) ? find.trim() : null;
  return (
    <div className="wh-whales">
      {by ? null : <div className="wh-bar"><Pick label="Order" value={sort} options={SORTS} onPick={setSort} /></div>}
      {sort === "mine" ? (
        <StarredList view={view} span={span} onWhale={onWhale} />
      ) : shown.length || other ? (
        <Rows span={span}>
          {other ? <Row w={other} x={null} view={view} price={price} on={on} onWhale={onWhale}><strong>Open</strong></Row> : null}
          {shown.map(({ x, tao, by }, i) => (
            <Row key={x.w} w={x.w} x={x} n={q ? place.get(x.w) : i + 1} view={view} price={price} on={on} onWhale={onWhale}>
              <span className="wh-by"><Change tao={by} amount={amount} /></span>
              <strong>{amount(tao)}</strong>
            </Row>
          ))}
        </Rows>
      ) : (
        <p className="wh-none">{q ? "No wallet matches." : sort === "added" ? "Nobody added in this time." : "Nobody sold in this time."}</p>
      )}
      {sort !== "mine" && list.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(() => true)}>Show all {list.length}</button> : null}
    </div>
  );
}

function Rows({ span, children }: { span: SpanKey; children: ReactNode }) {
  return (
    <>
      <p className="wh-cols" aria-hidden="true"><span>Wallet</span><span>Biggest subnets</span><span>Past {SPANS.find((s) => s.key === span)!.label}</span><span>In subnets</span></p>
      <ul className="wh-list">{children}</ul>
    </>
  );
}
/** One wallet: a tap opens what it holds, and its star is beside it. */
function Row({ w, x, n, view, price, on, onWhale, children }: { w: string; x: Whale | null; n?: number; view: WhaleView; price: (n: number) => number; on?: string | null; onWhale: (w: string) => void; children: ReactNode }) {
  const label = useLabels()[w];
  return (
    <li data-on={w === on || undefined}>
      <button type="button" aria-pressed={on === undefined || on === null ? undefined : w === on} onClick={() => onWhale(w)}>
        <span className="wh-n">{n}</span>
        <Owner w={w} who={view.who[w]} short />
        {x ? <Tops x={x} view={view} price={price} /> : <span className="wh-tops" />}
        {children}
      </button>
      <Star w={w} name={calledAs(w, view.who[w], label).name} />
    </li>
  );
}

/** The wallets the member starred, whichever they are, the most worth first. */
export function StarredList({ view: page, span, on, onWhale }: { view: WhaleView; span: SpanKey; on?: string | null; onWhale: (w: string) => void }) {
  const list = useStarred(page);
  const names = useNames(list.some((s) => page.who[s.w] === undefined));
  const { price, amount } = usePrices(page);
  const view = names ? { ...page, who: { ...names, ...page.who } } : page;
  if (!list.length) return <p className="wh-none">Tap the star next to a wallet to track it here.</p>;
  return (
    <Rows span={span}>
      {list.map(({ w, x, wait }) => (
        <Row key={w} w={w} x={x} view={view} price={price} on={on} onWhale={onWhale}>
          <span className="wh-by">{wait ? <i className="wh-flat">Reading</i> : <Change tao={x && flowOf(x, span, price)} amount={amount} />}</span>
          <strong>{x ? amount(totalOf(x, price)) : ""}</strong>
        </Row>
      ))}
    </Rows>
  );
}

/** What it holds, at a glance: its two biggest subnets with how much of it each is, and how many more there are. */
function Tops({ x, view, price }: { x: Whale; view: WhaleView; price: (n: number) => number }) {
  const all = x.holds.map((h) => ({ n: h[0], v: h[1] * price(h[0]) })).sort((a, b) => b.v - a.v);
  const sum = all.reduce((s, h) => s + h.v, 0);
  const held = all.filter((h) => h.v >= 5);
  return (
    <span className="wh-tops">
      {held.slice(0, 2).map((h) => {
        const name = view.nets[h.n]?.name ?? `Subnet ${h.n}`;
        return <span key={h.n}><Logo netuid={h.n} name={name} logo={view.nets[h.n]?.logo ?? null} size={24} /><b>{name}</b><i>{Math.max(1, Math.round((h.v / sum) * 100))}%</i></span>;
      })}
      {held.length > 2 ? <i>+{held.length - 2}</i> : null}
    </span>
  );
}

export default memo(WhaleList);

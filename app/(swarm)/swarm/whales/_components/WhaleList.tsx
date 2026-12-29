"use client";

import { memo, useState, type ReactNode } from "react";
import { bytesOf } from "@/lib/hub/myWallet";
import { isWallet } from "@/lib/hub/walletLook";
import { KIND_TAG, SPANS, calledAs, flowOf, totalOf, type SpanKey, type Whale, type WhaleView } from "@/lib/hub/whales";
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

/** The wallets with the most in subnet tokens: how much, what they did lately, in which subnets. `whole`: whale watch, with
    a search, and a view of its own for the starred ones. */
function WhaleList({ view, span, rows = 20, whole, onWhale }: { view: WhaleView; span: SpanKey; rows?: number; whole?: boolean; onWhale: (w: string) => void }) {
  const { price, amount } = usePrices(view);
  const [sort, setSort] = useState<Sort>("worth");
  const [find, setFind] = useState("");
  const [open, setOpen] = useState(false);
  const labels = useLabels();
  const place = new Map(view.whales.map((x, i) => [x.w, i + 1]));
  const q = find.trim().toLowerCase();
  const worth = (x: Whale) => totalOf(x, price);
  const flow = (x: Whale) => flowOf(x, span, price);
  const list = view.whales
    .filter((x) => (q ? `${x.w} ${labels[x.w] ?? ""} ${view.who[x.w]?.name ?? ""} ${KIND_TAG[view.who[x.w]?.kind ?? "whale"]}`.toLowerCase().includes(q) : true))
    .map((x) => ({ x, tao: worth(x), by: flow(x) }))
    .filter((r) => (sort === "added" ? (r.by ?? 0) > 1 : sort === "sold" ? (r.by ?? 0) < -1 : true))
    .sort((a, b) => (sort === "added" ? b.by! - a.by! : sort === "sold" ? a.by! - b.by! : b.tao - a.tao));
  const shown = open || q ? list : list.slice(0, rows);
  // an address that is not among them can be opened and starred all the same
  const other = !list.length && isWallet(find) && bytesOf(find.trim()) ? find.trim() : null;
  return (
    <div className="wh-whales">
      <div className="wh-bar">
        <Pick label="Order" value={sort} options={whole ? SORTS.slice(0, 3) : SORTS} onPick={setSort} />
        {whole ? (
          <label className="sg-find">
            <span className="sr-only">Find a wallet by name or address</span>
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or address" autoComplete="off" spellCheck={false} />
          </label>
        ) : null}
      </div>
      {sort === "mine" ? (
        <StarredList view={view} span={span} onWhale={onWhale} />
      ) : shown.length || other ? (
        <Rows span={span}>
          {other ? <Row w={other} x={null} view={view} price={price} onWhale={onWhale}><strong>Open</strong></Row> : null}
          {shown.map(({ x, tao, by }) => (
            <Row key={x.w} w={x.w} x={x} n={place.get(x.w)} view={view} price={price} onWhale={onWhale}>
              <span className="wh-by"><Change tao={by} amount={amount} /></span>
              <strong>{amount(tao)}</strong>
            </Row>
          ))}
        </Rows>
      ) : (
        <p className="wh-none">No wallet matches.</p>
      )}
      {sort !== "mine" && list.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {list.length}</button> : null}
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
function Row({ w, x, n, view, price, onWhale, children }: { w: string; x: Whale | null; n?: number; view: WhaleView; price: (n: number) => number; onWhale: (w: string) => void; children: ReactNode }) {
  const label = useLabels()[w];
  return (
    <li>
      <button type="button" onClick={() => onWhale(w)}>
        <span className="wh-n">{n}</span>
        <Owner w={w} who={view.who[w]} />
        {x ? <Tops x={x} view={view} price={price} /> : <span className="wh-tops" />}
        {children}
      </button>
      <Star w={w} name={calledAs(w, view.who[w], label).name} />
    </li>
  );
}

/** The wallets the member starred, whichever they are, the most worth first. */
export function StarredList({ view: page, span, onWhale }: { view: WhaleView; span: SpanKey; onWhale: (w: string) => void }) {
  const list = useStarred(page);
  const names = useNames(list.some((s) => page.who[s.w] === undefined));
  const { price, amount } = usePrices(page);
  const view = names ? { ...page, who: { ...names, ...page.who } } : page;
  if (!list.length) return <p className="wh-none">Tap the star next to a wallet to track it here.</p>;
  return (
    <Rows span={span}>
      {list.map(({ w, x, wait }) => (
        <Row key={w} w={w} x={x} view={view} price={price} onWhale={onWhale}>
          <span className="wh-by">{wait ? <i className="wh-flat">Reading</i> : <Change tao={x && flowOf(x, span, price)} amount={amount} />}</span>
          <strong>{x ? amount(totalOf(x, price)) : ""}</strong>
        </Row>
      ))}
    </Rows>
  );
}

/** A wallet's three biggest subnets, as logos. */
function Tops({ x, view, price }: { x: Whale; view: WhaleView; price: (n: number) => number }) {
  const all = x.holds.map((h) => ({ n: h[0], v: h[1] * price(h[0]) })).filter((h) => h.v >= 5).sort((a, b) => b.v - a.v);
  return (
    <span className="wh-tops">
      {all.slice(0, 3).map((h) => <Logo key={h.n} netuid={h.n} name={view.nets[h.n]?.name ?? `Subnet ${h.n}`} logo={view.nets[h.n]?.logo ?? null} size={32} />)}
      {all.length > 3 ? <i>+{all.length - 3}</i> : null}
    </span>
  );
}

export default memo(WhaleList);

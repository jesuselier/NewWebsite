"use client";

import { useMemo, useState } from "react";
import { KIND_TAG, SPANS, TAO, flowOf, totalOf, type SpanKey, type Whale, type WhaleView } from "@/lib/hub/whales";
import Logo from "../../subnets/_components/Logo";
import Pick from "../../subnets/_components/Pick";
import { Change, Owner, Star, TaoMark, usePrices } from "./bits";
import { useFollowed } from "./follow";

const SORTS = [
  { key: "worth", label: "Biggest" },
  { key: "added", label: "Adding" },
  { key: "sold", label: "Selling" },
  { key: "exchange", label: "Exchanges" },
  { key: "mine", label: "Following" },
] as const;
type Sort = (typeof SORTS)[number]["key"];

/** An exchange's wallets are its customers' coins: a list of their own, so the others show who the whales are. */
const HOUSE: ReadonlySet<string> = new Set(["exchange", "bridge", "chain"]);

/** The biggest wallets on Bittensor: what each is worth, what it has done lately, where its money is. */
export default function WhaleList({ view, span, rows = 20, search = true, onWhale }: { view: WhaleView; span: SpanKey; rows?: number; search?: boolean; onWhale: (w: string) => void }) {
  const { price, amount } = usePrices(view);
  const [sort, setSort] = useState<Sort>("worth");
  const [find, setFind] = useState("");
  const [open, setOpen] = useState(false);
  const mine = useFollowed();
  const house = (x: Whale) => HOUSE.has(view.who[x.w]?.kind ?? "whale");
  const place = useMemo(() => {
    const seen = { house: 0, whale: 0 };
    return new Map(view.whales.map((x) => [x.w, ++seen[HOUSE.has(view.who[x.w]?.kind ?? "whale") ? "house" : "whale"]]));
  }, [view.whales, view.who]);
  const q = find.trim().toLowerCase();
  const worth = (x: Whale) => totalOf(x, price);
  const flow = (x: Whale) => flowOf(x, span, price);
  const list = view.whales
    .filter((x) => (q ? `${x.w} ${view.who[x.w]?.name ?? ""} ${KIND_TAG[view.who[x.w]?.kind ?? "whale"]}`.toLowerCase().includes(q) : sort === "mine" ? mine.includes(x.w) : house(x) === (sort === "exchange")))
    .map((x) => ({ x, tao: worth(x), by: flow(x) }))
    .filter((r) => (sort === "added" ? (r.by ?? 0) > 1 : sort === "sold" ? (r.by ?? 0) < -1 : true))
    .sort((a, b) => (sort === "added" ? b.by! - a.by! : sort === "sold" ? a.by! - b.by! : b.tao - a.tao));
  const shown = open || q ? list : list.slice(0, rows);
  const words = SPANS.find((s) => s.key === span)!.label;
  return (
    <div className="wh-whales">
      <div className="wh-bar">
        <Pick label="Order" value={sort} options={SORTS} onPick={setSort} />
        {search ? (
          <label className="sg-find">
            <span className="sr-only">Find a wallet by name or address</span>
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or address" autoComplete="off" spellCheck={false} />
          </label>
        ) : null}
      </div>
      {shown.length ? (
        <>
          <p className="wh-cols" aria-hidden="true"><span>Wallet</span><span>Biggest holdings</span><span>Past {words}</span><span>Worth</span></p>
          <ul className="wh-list">
            {shown.map(({ x, tao, by }) => (
              <li key={x.w}>
                <button type="button" onClick={() => onWhale(x.w)}>
                  <span className="wh-n">{place.get(x.w)}</span>
                  <Owner w={x.w} who={view.who[x.w]} />
                  <Tops x={x} view={view} price={price} />
                  <span className="wh-by"><Change tao={by} amount={amount} /></span>
                  <strong>{amount(tao)}</strong>
                </button>
                <Star w={x.w} name={view.who[x.w]?.name ?? x.w.slice(0, 6)} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="wh-none">{sort === "mine" && !mine.length ? "Tap the star next to a wallet to follow it." : "No wallet matches."}</p>
      )}
      {list.length > shown.length ? <button type="button" className="btn-out sg-all" onClick={() => setOpen(true)}>Show all {list.length}</button> : null}
    </div>
  );
}

/** The three biggest things in a wallet, as logos. */
function Tops({ x, view, price }: { x: Whale; view: WhaleView; price: (n: number) => number }) {
  const tao = x.free + (x.holds.find((h) => h[0] === 0)?.[1] ?? 0);
  const all = [{ n: TAO, v: tao }, ...x.holds.filter((h) => h[0] > 0).map((h) => ({ n: h[0], v: h[1] * price(h[0]) }))].filter((h) => h.v >= 5).sort((a, b) => b.v - a.v);
  return (
    <span className="wh-tops">
      {all.slice(0, 3).map((h) => (h.n <= 0 ? <TaoMark key={h.n} size={32} /> : <Logo key={h.n} netuid={h.n} name={view.nets[h.n]?.name ?? `Subnet ${h.n}`} logo={view.nets[h.n]?.logo ?? null} size={32} />))}
      {all.length > 3 ? <i>+{all.length - 3}</i> : null}
    </span>
  );
}

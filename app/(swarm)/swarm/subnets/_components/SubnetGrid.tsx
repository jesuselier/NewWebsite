"use client";

import { useMemo, useState } from "react";
import { signedPct } from "@/lib/hub/format";
import { priceText, SPANS, type OverviewItem } from "@/lib/hub/subnetView";
import Logo from "./Logo";
import Pick from "./Pick";
import { ScoreChip } from "./Score";
import Shape from "./Shape";
import { useUnit } from "./unit";

type Order = "big" | "up" | "down" | "new";
const ORDERS = [
  { key: "big", label: "Biggest" },
  { key: "up", label: "Up most" },
  { key: "down", label: "Down most" },
  { key: "new", label: "Newest" },
] as const satisfies readonly { key: Order; label: string }[];
const FIRST = 24;

/** Every subnet as a card (a row on phones): 30 days of candles, the price and the past day, in the day's colour. The search also reads what each one says it is. */
export default function SubnetGrid({ items, base, hasUsd, taoUsd }: { items: OverviewItem[]; base: string; hasUsd: boolean; taoUsd: number | null }) {
  const unit = useUnit(hasUsd);
  const [order, setOrder] = useState<Order>("big");
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const day = SPANS.indexOf("1d");
  const month = SPANS.indexOf("30d");
  const q = find.trim().toLowerCase().replace(/^(sn|subnet)\s*#?(?=\d)/, "");
  const list = useMemo(() => {
    const hits = q ? items.filter((x) => String(x.n) === q || x.name.toLowerCase().includes(q) || (x.line ?? "").toLowerCase().includes(q)) : items;
    if (order === "big") return hits;
    const ch = (x: OverviewItem) => x[unit].sp[day]?.[2];
    const by: Record<Exclude<Order, "big">, (a: OverviewItem, b: OverviewItem) => number> = {
      up: (a, b) => (ch(b) ?? -9) - (ch(a) ?? -9),
      down: (a, b) => (ch(a) ?? 9) - (ch(b) ?? 9),
      new: (a, b) => b.since - a.since,
    };
    return [...hits].sort(by[order]);
  }, [items, q, order, unit, day]);
  const shown = all || q ? list : list.slice(0, FIRST);
  const price = (x: OverviewItem) => (x.px === null ? "" : unit === "usd" ? (taoUsd === null ? "" : priceText(x.px * taoUsd, "usd")) : priceText(x.px, "tao", true));
  return (
    <section className="sg" aria-labelledby="sg-h">
      <div className="sg-head">
        <h2 id="sg-h">Find a subnet</h2>
        <label className="sg-find">
          <span className="sr-only">Search by name or number</span>
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name or number" autoComplete="off" spellCheck={false} />
        </label>
        <Pick label="Order" value={order} options={ORDERS} onPick={setOrder} wide />
      </div>
      {shown.length ? (
        <ul className="sg-list" data-unit={unit}>
          {shown.map((x) => {
            const d = x[unit].sp[day]?.[2] ?? null;
            const m = x[unit].sp[month]?.[2] ?? null;
            return (
              <li key={x.n}>
                <a className="sc" data-dir={d === null ? undefined : d >= 0 ? "up" : "dn"} href={`${base}/${x.slug}`}>
                  <Logo netuid={x.n} name={x.name} logo={x.logo} size={40} />
                  <span className="sc-id"><b>{x.name}</b><i>Subnet {x.n}{x.score ? <ScoreChip score={x.score[0]} verdict={x.score[1]} /> : null}</i></span>
                  <span className="sc-px"><b>{price(x)}</b>{!x.open ? <i>Not trading yet</i> : d === null ? <i>New</i> : <i className={d >= 0 ? "up" : "dn"}>{signedPct(d, 1)}<em> past day</em></i>}</span>
                  <span className="sc-shape"><Shape shape={x[unit].shape} label={`${x.name}, 30 days${m === null ? "" : `: ${signedPct(m, 1)}`}`} /></span>
                  <span className="sc-month"><span>{m === null ? (!x.open ? "" : x.young ? "Trading for less than 30 days" : "30 days") : <>30 days <b className={m >= 0 ? "up" : "dn"}>{signedPct(m, 1)}</b></>}</span>{x.score ? <span className="sc-score"><span aria-hidden="true">Score</span><ScoreChip score={x.score[0]} verdict={x.score[1]} /></span> : null}</span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="sg-none">No subnet matches &ldquo;{find.trim()}&rdquo;.</p>
      )}
      {!all && !q && list.length > FIRST ? (
        <button type="button" className="btn-out sg-all" onClick={() => setAll(true)}>
          Show all {list.length}
        </button>
      ) : null}
    </section>
  );
}

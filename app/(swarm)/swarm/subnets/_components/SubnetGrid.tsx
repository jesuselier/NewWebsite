"use client";

import { useMemo, useState } from "react";
import { signedPct } from "@/lib/hub/format";
import { changeNow, priceText, SPANS, type OverviewItem, type Unit } from "@/lib/hub/subnetView";
import Logo from "./Logo";
import Pick from "./Pick";
import { ScoreChip } from "./Score";
import Shape from "./Shape";
import { useUnit } from "./unit";
import { useNow } from "./useNow";

type Order = "big" | "up" | "down" | "new";
const ORDERS = [
  { key: "big", label: "Biggest" },
  { key: "up", label: "Up most" },
  { key: "down", label: "Down most" },
  { key: "new", label: "Newest" },
] as const satisfies readonly { key: Order; label: string }[];
const FIRST = 24;

/** One subnet: its price and its changes move with the live feed. The order they stand in does not. */
function Card({ x, href, unit, taoUsd, at }: { x: OverviewItem; href: string; unit: Unit; taoUsd: number | null; at: number }) {
  const now = useNow(x.n, { tao: x.px, taoUsd, at });
  const px = unit === "usd" ? now.usd : now.tao;
  const then = x.px === null ? null : unit === "tao" ? x.px : taoUsd === null ? null : x.px * taoUsd;
  const d = changeNow(x[unit].sp[SPANS.indexOf("1d")]?.[2], then, px);
  const m = changeNow(x[unit].sp[SPANS.indexOf("30d")]?.[2], then, px);
  return (
    <li>
      <a className="sc" data-dir={d === null ? undefined : d >= 0 ? "up" : "dn"} href={href}>
        <Logo netuid={x.n} name={x.name} logo={x.logo} size={40} />
        <span className="sc-id"><b>{x.name}</b><i>Subnet {x.n}{x.score ? <ScoreChip score={x.score[0]} verdict={x.score[1]} /> : null}</i></span>
        <span className="sc-px"><b>{px === null ? "" : priceText(px, unit, true)}</b>{!x.open ? <i>Not trading yet</i> : d === null ? <i>New</i> : <i className={d >= 0 ? "up" : "dn"}>{signedPct(d, 1)}<em> past day</em></i>}</span>
        <span className="sc-shape"><Shape shape={x[unit].shape} label={`${x.name}, 30 days${m === null ? "" : `: ${signedPct(m, 1)}`}`} /></span>
        <span className="sc-month"><span>{m === null ? (!x.open ? "" : x.young ? "Trading for less than 30 days" : "30 days") : <>30 days <b className={m >= 0 ? "up" : "dn"}>{signedPct(m, 1)}</b></>}</span>{x.score ? <span className="sc-score"><span aria-hidden="true">Score</span><ScoreChip score={x.score[0]} verdict={x.score[1]} /></span> : null}</span>
      </a>
    </li>
  );
}

/** Every subnet as a card (a row on phones): 30 days of candles, the price and the past day, in the day's colour. The search also reads what each one says it is. */
export default function SubnetGrid({ items, base, hasUsd, taoUsd, at }: { items: OverviewItem[]; base: string; hasUsd: boolean; taoUsd: number | null; at: number }) {
  const unit = useUnit(hasUsd);
  const [order, setOrder] = useState<Order>("big");
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const day = SPANS.indexOf("1d");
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
          {shown.map((x) => <Card key={x.n} x={x} href={`${base}/${x.slug}`} unit={unit} taoUsd={taoUsd} at={at} />)}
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

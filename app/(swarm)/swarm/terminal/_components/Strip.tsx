"use client";

import { usdPrice } from "@/lib/hub/format";
import { priceText } from "@/lib/hub/subnetView";
import { changeOf, noChange, type TermRow, type TermView } from "@/lib/hub/terminal";
import { useSubnets } from "../../whales/_components/follow";
import { warmNet } from "../../whales/_components/SubnetCard";
import { Mark, Pct, Tick } from "./bits";
import Icon from "./Icon";
import { useNows, warmChart } from "./live";

/** Shown until the member stars a subnet: the biggest ones. */
const FIRST = 6;
export const stripOf = (rows: readonly TermRow[], kept: readonly number[] | null): readonly number[] => (kept?.length ? kept : rows.slice(0, FIRST).map((r) => r.n));

/** TAO and the member's watchlist, over every screen (Jesus, Dec 28, 2026: "other terminals like FOMO"): the price, the day's change, a tap away. */
export default function Strip({ view, on, onNet, onEdit }: { view: TermView; on: number | undefined; /** Null for TAO: no chart on this screen goes to it. */ onNet: (n: number) => (() => void) | null; onEdit: () => void }) {
  const kept = useSubnets();
  const { live, usd, unit } = useNows(view);
  const was = view.taoWas[0];
  const chip = (n: number, row: TermRow | null, /** What makes it light up. */ own: number | null, text: string, by: number | null) => {
    const go = onNet(n);
    const inside = <><Mark row={row} size={24} /><b>{row?.name ?? "TAO"}</b><Tick value={own}>{text}</Tick><Pct by={by} none={row ? noChange(row, "d1") : ""} /></>;
    return <li key={n}>{go ? <button type="button" aria-current={on === n || undefined} onPointerDown={() => (n ? warmNet(n) : warmChart(0))} onClick={go}>{inside}</button> : <div>{inside}</div>}</li>;
  };
  return (
    <div className="tm-strip">
      <ul aria-label={kept?.length ? "Your watchlist" : "The largest subnets"}>
        {usd === null ? null : chip(0, null, usd, usdPrice(usd), was ? usd / was - 1 : null)}
        {stripOf(view.rows, kept).map((n) => {
          const r = view.rows.find((x) => x.n === n);
          if (!r) return null;
          const now = live(r);
          const px = now.px === null ? null : unit === "usd" ? now.px * now.usd! : now.px;
          return chip(n, r, now.px, px === null ? "" : priceText(px, unit, true), changeOf(r, "d1", now, view));
        })}
      </ul>
      <button type="button" className="tm-more" onClick={onEdit}><Icon of="plus" size={20} /><span className="sr-only">Add to your watchlist</span></button>
    </div>
  );
}
